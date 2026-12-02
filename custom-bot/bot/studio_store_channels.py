"""Native store catalog and scoped channel setup. Existing channels are reused."""
import logging,discord
from studio_launch import GUILD,SETTINGS,record_id
from studio_shop import PRODUCTS
from studio_store import info,order_number
from studio_orders import paid_order
from studio_launch import completed_order
from studio_pricing import euros
log=logging.getLogger('novalab')
MEMBER=1576442818262470857
SHOP=1576520842668412978
ADMIN=1576520872414543882
SPECS={'giveaways':('🎁｜𝗴𝗶𝘃𝗲𝗮𝘄𝗮𝘆𝘀',SHOP,True),'payment_logs':('💳｜𝘇𝗮𝗵𝗹𝘂𝗻𝗴𝘀-𝗹𝗼𝗴𝘀',ADMIN,False)}
async def private_channel(c,g):
    if not isinstance(c,discord.TextChannel) or c.category_id!=ADMIN or c.permissions_for(g.default_role).view_channel:raise ValueError('Zahlungslog nicht privat')
    for role in await g.fetch_roles():
        if not role.permissions.administrator and role not in g.me.roles and c.permissions_for(role).view_channel:raise ValueError('Zahlungslog nicht privat')
    for target,ow in c.overwrites.items():
        if isinstance(target,discord.Member) and target.id not in (g.owner_id,g.me.id) and not target.guild_permissions.administrator and ow.view_channel is True:raise ValueError('Unerwarteter Einzelzugriff')
        if isinstance(target,discord.Object) and ow.view_channel is True:raise ValueError('Unbekannter Einzelzugriff')
class StudioStoreChannels:
    async def store_channel_setup(self):
        if self.guild_id!=GUILD:return
        r=await self.record(SETTINGS);d=r['data']
        if d.get('store_channels_v1')=='ready':return
        g=self.guild();channels=await g.fetch_channels();member=g.get_role(MEMBER)
        if not member:raise ValueError('Mitgliedsrolle fehlt')
        saved=dict(d.get('store_channel_ids',{}))
        for key,(name,parent_id,public) in SPECS.items():
            parent=next((x for x in channels if x.id==parent_id and isinstance(x,discord.CategoryChannel)),None)
            if not parent:raise ValueError('Kategorie fehlt')
            matches=[x for x in channels if isinstance(x,discord.TextChannel) and x.category_id==parent_id and (x.name==name or str(x.id)==str(saved.get(key)))]
            if len(matches)>1:raise ValueError('Kanal nicht eindeutig: '+key)
            c=matches[0] if matches else None
            if not c:
                ow={g.default_role:discord.PermissionOverwrite(view_channel=False,send_messages=False),g.me:discord.PermissionOverwrite(view_channel=True,send_messages=True,read_message_history=True)}
                if public:ow[member]=discord.PermissionOverwrite(view_channel=True,read_message_history=True,send_messages=False,add_reactions=False,create_public_threads=False,create_private_threads=False,send_messages_in_threads=False)
                c=await g.create_text_channel(name,category=parent,overwrites=ow,topic='LiveryLab Studios • '+('Giveaways' if public else 'Privates Zahlungsprotokoll'),reason='LiveryLab Store')
            if c.permissions_for(g.default_role).view_channel or c.permissions_for(member).view_channel!=public or (public and c.permissions_for(member).send_messages):raise ValueError('Kanalrechte stimmen nicht: '+key)
            if not public:await private_channel(c,g)
            saved[key]=str(c.id)
            r=await self.record(SETTINGS);d=r['data']
            if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**d,'store_channel_ids':saved}}):raise RuntimeError('Kanaleinstellungen gleichzeitig geändert')
        r=await self.record(SETTINGS)
        if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**r['data'],'store_channels_v1':'ready'}}):raise RuntimeError('Kanaleinstellungen gleichzeitig geändert')
        await self.refresh()
    async def store_catalog(self):
        if self.guild_id!=GUILD:return
        cfg=await self.store_settings();rows=await self.store_orders(True)
        free=max(0,cfg['capacity']-sum(not completed_order(t) for t in rows))
        signature=(str(cfg),free)
        if signature==getattr(self,'_catalog_signature',None):return
        from studio_tickets import shop_panel
        r=await self.record(record_id(34),'panels');d=r['data'];new=shop_panel(d)
        fields=[]
        for key,p in PRODUCTS.items():
            text='  •  '.join(('Klein' if pack['key']=='small' else 'Groß')+' — **'+cfg['prices'].get(key+':'+pack['key'],pack['price'])+'**' for pack in p['packages'])
            if key in cfg['disabled']:text='Derzeit deaktiviert.'
            fields.append({'name':p['title'],'value':text,'inline':False})
        fields.append({'name':'✨ Custom-Anfrage','value':'Derzeit deaktiviert.' if 'custom' in cfg['disabled'] else 'Individuelles Angebot.','inline':False})
        fields.append({'name':'📋 Bestellstatus','value':{'open':'Geöffnet','paused':'Pausiert','closed':'Geschlossen'}[cfg['state']]+f' · {free} freie Plätze. Zahlung erst nach Fertigstellung.','inline':False})
        new['embeds'][0]['fields']=fields
        c=await self.channel(d['channel_id']);msg=await c.fetch_message(int(d['message_id']))
        if msg.author.id!=self.user.id:raise ValueError('Fremdes Shop-Panel')
        await self.edit_panel(msg,new)
        if new!=d and not await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':new}):raise RuntimeError('Shop gleichzeitig geändert')
        self._catalog_signature=signature
    async def store_log_worker(self):
        import asyncio
        if self.guild_id!=GUILD:return
        settings=(await self.record(SETTINGS))['data'];cid=settings.get('store_channel_ids',{}).get('payment_logs')
        if not cid:return
        c=await self.channel(cid);await private_channel(c,self.guild())
        rows=await self.db.get('tickets','metadata->shop_order->>payment_confirmed_at=not.is.null&metadata->shop_order->>payment_log_id=is.null&metadata->shop_order->>payment_requested_at=not.is.null&metadata->shop_order->>shop_number=is.null&limit=50')
        for row in rows:
            async with self.locks.setdefault(f"ticket-action:{row['id']}",asyncio.Lock()):
                try:
                    t=(await self.db.get('tickets',f"id=eq.{row['id']}&limit=1"))[0];o=info(t)
                    if not paid_order(t) or o.get('payment_log_id'):continue
                    marker='LiveryLab • Zahlung '+order_number(t)
                    async for msg in c.history(limit=100):
                        if msg.author.id==self.user.id and any(e.footer.text in (marker,marker.replace('LiveryLab','NovaLab').replace('LIVERYLAB','NOVALAB')) for e in msg.embeds):break
                    else:
                        if o.get('payment_log_state')=='sending':raise RuntimeError('Versandstatus unklar, manuell prüfen')
                        o={**o,'payment_log_state':'sending'}
                        if not await self.db.patch('tickets',f"id=eq.{t['id']}",{'metadata':{**t['metadata'],'shop_order':o}}):raise RuntimeError('Auftrag geändert')
                        embed=discord.Embed(title='🎁 Gewinn bestätigt' if o.get('giveaway_id') else '💳 Zahlung bestätigt',description=f"**{order_number(t)}** · {o['package']}\nBetrag: **{euros(o['paid_cents'])}**\nKunde: <@{t['user_id']}>\nBestätigt: <@{o['payment_confirmed_by']}>\nZeitpunkt: {o['payment_confirmed_at']}",color=0x4936A8)
                        embed.set_footer(text=marker);msg=await c.send(embed=embed,allowed_mentions=discord.AllowedMentions.none())
                    await self.db.patch('tickets',f"id=eq.{t['id']}",{'metadata':{**t['metadata'],'shop_order':{**o,'payment_log_id':str(msg.id),'payment_log_state':'sent'}}})
                except Exception:log.exception('Zahlungslog ausstehend')
    async def store_portfolio(self,i,title,description,url):
        await self.store_owner(i)
        if not title.strip() or len(title)>120 or not description.strip() or len(description)>1500:raise ValueError('Titel 1–120, Text 1–1500 Zeichen')
        if url and (not url.startswith('https://') or len(url)>512):raise ValueError('Nur HTTPS-Links bis 512 Zeichen')
        c=await self.channel('1576520846061740055')
        if not c.permissions_for(self.guild().get_role(MEMBER)).view_channel:raise ValueError('Portfolio nicht sichtbar')
        embed=discord.Embed(title='🎨 '+title,description=description,color=0x4936A8);embed.set_footer(text='LiveryLab Studios • Portfolio')
        view=discord.ui.View(timeout=180);confirm=discord.ui.Button(label='Referenz veröffentlichen',style=discord.ButtonStyle.success)
        async def submit(j):
            try:
                await self.store_owner(j)
                if j.user.id!=i.user.id:raise ValueError('Nicht berechtigt')
                await j.response.defer(ephemeral=True);view.stop()
                public=discord.ui.View(timeout=None)
                if url:public.add_item(discord.ui.Button(label='Projekt ansehen',url=url))
                await c.send(embed=embed,view=public,allowed_mentions=discord.AllowedMentions.none())
                await j.followup.send('Referenz veröffentlicht.',ephemeral=True)
            except Exception as e:
                if j.response.is_done():await j.followup.send(str(e)[:300],ephemeral=True)
                else:await j.response.send_message(str(e)[:300],ephemeral=True)
        confirm.callback=submit;view.add_item(confirm)
        await i.followup.send('Vorschau – nur veröffentlichen, wenn der Kunde zugestimmt hat.',embed=embed,view=view,ephemeral=True)
    async def store_team_stats(self,i):
        await self.store_owner(i);stats={}
        for t in await self.store_orders():
            uid=info(t).get('developer_id')
            if uid:
                total,done=stats.get(uid,(0,0));stats[uid]=(total+1,done+int(completed_order(t)))
        text='\n'.join(f'<@{uid}> · {total} zugewiesen · {done} abgeschlossen' for uid,(total,done) in sorted(stats.items(),key=lambda x:-x[1][0]))
        await i.followup.send(text[:1900] or 'Noch keine Entwicklerzuweisungen.',ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
