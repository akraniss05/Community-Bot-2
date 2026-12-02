"""Single-guild ticket routing, persistent controls and confirmed handoffs."""
import asyncio, logging, uuid, json
from datetime import datetime, timezone, timedelta
import discord
from studio_i18n import tr,ticket_lang,localize_view,localize_embed
from studio_launch import GUILD, SETTINGS, record_id, is_shop_ticket, completed_order
from studio_shop import PRODUCTS, PRODUCT_CATEGORIES, SHOP_CHANNEL, CUSTOM_CATEGORY
from studio_pricing import offer_display
from studio_orders import paid_order, agreed_price, ADMIN_IDS
log=logging.getLogger('novalab')
ROLE_NAMES={'ticket':'LiveryLab Team Ticket','development':'LiveryLab Team Development','admin':'LiveryLab Administration'}
CATEGORY_TEAMS={10:'ticket',11:'ticket',12:'development',13:'development',14:'development',15:'ticket',16:'admin',17:'admin'}
def support_panel(data):
    return {**data,**json.loads("{\"embeds\":[{\"color\":3162015,\"image\":{\"url\":\"https://akraniss05.github.io/NovaLab-Studis-Own-Bot/panels/tickets.png\"},\"title\":\"🎫 SUPPORT CENTER\",\"fields\":[{\"name\":\"💬 Allgemeiner Support\",\"value\":\"Fragen und Hilfe rund um LiveryLab.\",\"inline\":false},{\"name\":\"🛠️ Technische Probleme\",\"value\":\"Fehler oder Probleme mit einem Auftrag.\",\"inline\":false},{\"name\":\"⚠️ Beschwerde\",\"value\":\"Vertrauliche Anliegen.\",\"inline\":false},{\"name\":\"🤝 Partnerschaft\",\"value\":\"Kooperationen und gemeinsame Projekte.\",\"inline\":false},{\"name\":\"🔒 Privat & sicher\",\"value\":\"Keine Passwörter oder Bot-Tokens teilen. Bestellungen bitte über den Shop.\",\"inline\":false}],\"footer\":{\"text\":\"LIVERYLAB STUDIOS • Creating the Future\"},\"description\":\"**WIR SIND FÜR DICH DA.**\\n\\nWähle dein Anliegen. Dein Ticket ist privat und wird vom zuständigen Team bearbeitet.\"}]}"),'buttons':[b for b in data.get('buttons',[]) if b.get('target') not in (*PRODUCT_CATEGORIES,CUSTOM_CATEGORY)],
        'selects':[{**s,'options':[o for o in s['options'] if o.get('target') not in (*PRODUCT_CATEGORIES,CUSTOM_CATEGORY)]} for s in data.get('selects',[]) if any(o.get('target') not in (*PRODUCT_CATEGORIES,CUSTOM_CATEGORY) for o in s['options'])]}
def shop_panel(data):
    embeds=json.loads("[{\"color\":4798120,\"image\":{\"url\":\"https://akraniss05.github.io/NovaLab-Studis-Own-Bot/panels/services.png\"},\"title\":\"💎 LIVERYLAB SERVICES\",\"fields\":[{\"name\":\"🖥️ Discord-Server\",\"value\":\"Klein — **10 €**  •  Groß — **25 €**\",\"inline\":false},{\"name\":\"🤖 Discord-Bot\",\"value\":\"Klein — **ab 10 €**  •  Groß — **auf Anfrage**\",\"inline\":false},{\"name\":\"🌐 Website\",\"value\":\"Klein — **ab 25 €**  •  Groß — **auf Anfrage**\",\"inline\":false},{\"name\":\"✨ Custom-Anfrage\",\"value\":\"Individuelles Angebot für besondere Wünsche.\",\"inline\":false},{\"name\":\"📋 Bestellen\",\"value\":\"Leistung wählen → Paket auswählen → Wunsch senden.\\nUnverbindliche Anfrage; Endpreis vor Beginn vereinbaren.\",\"inline\":false}],\"footer\":{\"text\":\"LIVERYLAB STUDIOS • Creating the Future\"},\"description\":\"**DEIN PROJEKT. UNSERE UMSETZUNG.**\\n\\nIndividuelle Lösungen für Community, Gaming und Business.\"}]")
    return {**data,'embeds':embeds,'buttons':[{'label':p['title'].split(' ',1)[1],'emoji':p['title'].split(' ',1)[0],'action':'shop','target':k,'style':1} for k,p in PRODUCTS.items()]+[{'label':'Custom-Anfrage','emoji':'✨','action':'shop','target':'custom','style':2}],'selects':[]}
def order_questions(product):
    return []
def ticket_controls(tid,t=None,staff_menu=False):
    view=discord.ui.View(timeout=None)
    lang=ticket_lang(t or {})
    if t and is_shop_ticket(t):
        if staff_menu:
            for label,action,disabled in [('Geld erhalten','payment',paid_order(t) or completed_order(t) or not (t.get('metadata') or {}).get('shop_order',{}).get('payment_requested_at')),('Übergabe abgeschlossen','complete',completed_order(t) or not paid_order(t))]:
                view.add_item(discord.ui.Button(label=label,style=discord.ButtonStyle.success,custom_id=f'll10:ticket_{action}:{tid}',disabled=disabled or t['status'] not in ('open','claimed')))
            return localize_view(view,lang)
        from studio_store import customer_buttons
        for btn in customer_buttons(t):view.add_item(btn)
        return localize_view(view,lang)
    for label,action,emoji,style in [('Claimen','claim','🙋',1),('Freigeben','release','↩️',2),('Weitergeben','handoff','🔄',1),('Schließen','close','🔒',4),('Löschen','delete_prompt','🗑️',4)]:
        if t and is_shop_ticket(t) and action in ('claim','release','handoff'):continue
        view.add_item(discord.ui.Button(label=label,emoji=emoji,style=discord.ButtonStyle(style),custom_id=f'll10:ticket_{action}:{tid}'))
    if t and is_shop_ticket(t):
        view.add_item(discord.ui.Button(label='Gewinn bestätigen' if (t.get('metadata') or {}).get('shop_order',{}).get('giveaway_id') else 'Zahlung bestätigen',emoji='💶',style=discord.ButtonStyle.primary,custom_id=f'll10:ticket_payment:{tid}',row=1,disabled=paid_order(t) or completed_order(t) or not (t.get('metadata') or {}).get('shop_order',{}).get('payment_requested_at') or t['status'] not in ('open','claimed')))
        view.add_item(discord.ui.Button(label='Übergabe abgeschlossen',emoji='✅',style=discord.ButtonStyle.success,custom_id=f'll10:ticket_complete:{tid}',row=1,disabled=completed_order(t) or not paid_order(t) or t['status'] not in ('open','claimed')))

    if t:
        actions={'claim':('open',),'release':('claimed',),'handoff':('claimed',),'close':('open','claimed'),'delete_prompt':('closed','archived')}
        for item in view.children:
            action=item.custom_id.split(':')[1].removeprefix('ticket_')
            if action in actions:item.disabled=t['status'] not in actions[action]
    return localize_view(view,lang)
def ticket_embed(t,category):
    meta=t.get('metadata') or {};order=meta.get('shop_order') or {}
    embed=discord.Embed(title=f"{'🛍️' if is_shop_ticket(t) else '🎫'} Ticket #{t['id']} · {category['name']}"[:256],description='**LIVERYLAB / PRIVATE WORKSPACE**\nUnser Team hilft dir hier weiter. Deine Anfrage bleibt im privaten Ticket.\nBitte keine Passwörter oder Bot-Tokens teilen.',color={'open':0x4936A8,'claimed':0x303F9F,'closed':0x64748B,'archived':0x475569}.get(t['status'],0x4936A8))
    embed.add_field(name='📌 Status',value={'open':'🟢 Offen','claimed':'🔵 In Bearbeitung','closed':'🔒 Geschlossen','archived':'⚫ Archiviert'}.get(t['status'],'In Vorbereitung'),inline=True)
    uid=str(t.get('assigned_to') or '')
    embed.add_field(name='👤 Bearbeiter',value=f'<@{uid}>' if uid.isdecimal() else 'Noch nicht übernommen',inline=True)
    if is_shop_ticket(t):
        from studio_store import order_card
        embed=order_card(t)
        if t['status'] in ('open','claimed') and not completed_order(t) and not meta.get('ticket_answers'):embed.add_field(name='💬 Dein Wunsch',value='Weitere Wünsche kannst du direkt hier im Ticket besprechen.',inline=False)
    if not is_shop_ticket(t):embed=localize_embed(embed,ticket_lang(t))
    answers=meta.get('ticket_answers') or []
    if str(t.get('category_id'))==record_id(71) or str(category.get('id'))==record_id(71):
        answers=[(label,answer) for label,answer in answers if str(label) in ('Kundennummer','Anliegen','Wie können wir dir helfen?')]
        if meta.get('customer_support_number') and not any(label=='Kundennummer' for label,_ in answers):
            answers.insert(0,('Kundennummer',meta['customer_support_number']))
    if answers:
        # Bounded by Discord embed field and total character limits; full answers remain in metadata.
        for label,answer in answers[:5]:embed.add_field(name=tr(str(label),ticket_lang(t))[:256] or tr('Anliegen',ticket_lang(t)),value=str(answer)[:800] or '—',inline=False)
    if not is_shop_ticket(t):embed.set_footer(text=tr(f'LIVERYLAB STUDIOS • Ticket #{t["id"]:04d} • Privater Support',ticket_lang(t)))
    return embed
def review_window_open(t,now=None):
    if not completed_order(t) or (t.get('metadata') or {}).get('ticket_review') or (t.get('metadata') or {}).get('review_skipped'):return False
    if not t.get('closed_at'):return True
    closed=datetime.fromisoformat(t['closed_at'].replace('Z','+00:00'))
    return (now or datetime.now(timezone.utc))<closed+timedelta(hours=24)
def active_handoff(t,token,uid,now=None):
    p=(t.get('metadata') or {}).get('handoff') or {}
    return (t['status']=='claimed' and p.get('token')==token and p.get('to')==str(uid)
        and p.get('from')==t.get('assigned_to') and p.get('expires_at','')>(now or datetime.now(timezone.utc)).isoformat())
class StudioTickets:
    async def studio_shop_panel_sync(self):
        if self.guild_id!=GUILD:return
        settings=await self.record(SETTINGS)
        if settings['data'].get('studio_shop_panel_v84')=='ready':return
        # Publish customer-facing shop independently of team-role provisioning.
        for n,transform in ((30,support_panel),(34,shop_panel)):
            r=await self.record(record_id(n),'panels');d=r['data'];new=transform(d)
            if not d.get('message_id') or not d.get('channel_id'):raise ValueError('Panel ist noch nicht veröffentlicht')
            c=await self.channel(d['channel_id']);msg=await c.fetch_message(int(d['message_id']))
            if msg.author.id!=self.user.id:raise ValueError('Fremdes Panel wird nicht verändert')
            await self.edit_panel(msg,new)
            if new!=d and not await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':new}):raise RuntimeError('Panel gleichzeitig verändert')
        settings=await self.record(SETTINGS)
        if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{settings['version']}",{'data':{**settings['data'],'studio_shop_panel_v84':'ready'}}):raise RuntimeError('Einstellungen gleichzeitig verändert')
        log.info('LiveryLab V8.1 shop panels synchronized')
    async def studio_ticket_setup(self):
        if self.guild_id!=GUILD:return
        settings=await self.record(SETTINGS)
        if settings['data'].get('studio_ticket_v8')=='ready':return
        g=self.guild();roles=await g.fetch_roles();assigned={}
        for key,name in ROLE_NAMES.items():
            known={'ticket':1576543397647224872,'development':1576543399111295006,'admin':1576543404811231343}
            matches=[r for r in roles if r.id==known[key] or r.name==name]
            if len(matches)>1 or any(r.managed or r.is_default() for r in matches):raise ValueError(f'Rolle {name} ist nicht eindeutig oder wird extern verwaltet')
            role=matches[0] if matches else await g.create_role(name=name,permissions=discord.Permissions.none(),colour=discord.Colour({'ticket':0x8B5CF6,'development':0x22D3EE,'admin':0xEF4444}[key]),hoist=True,mentionable=False,reason='LiveryLab Ticket-Teams')
            if not matches and role>=g.me.top_role:raise ValueError(f'Bot-Rolle muss über {name} stehen')
            assigned[key]=role
        for n,key in CATEGORY_TEAMS.items():
            r=await self.record(record_id(n),'ticket_categories');d=r['data']
            targets=list(dict.fromkeys([assigned[key],assigned['admin']]))
            # Existing channels keep manual/participant permissions; add the new team access.
            for t in await self.db.get('tickets',f"category_id=eq.{r['id']}&status=in.(open,claimed,closed)&limit=1000"):
                if not t.get('channel_id'):continue
                try:c=await self.channel(t['channel_id'])
                except discord.NotFound:continue
                for role in targets:
                    perms=c.overwrites_for(role)
                    if perms.view_channel is not True or perms.send_messages is not True or perms.read_message_history is not True:
                        perms.view_channel=True;perms.send_messages=True;perms.read_message_history=True
                        await c.set_permissions(role,overwrite=perms,reason='LiveryLab Ticket-Team')
                # Refresh only the bot's own original ticket control message.
                if is_shop_ticket(t):continue
                async for msg in c.history(limit=15,oldest_first=True):
                    if msg.author.id==self.user.id and any(getattr(x,'custom_id',None) in (f"nova:ticket_claim:{t['id']}",f"nova:order_manage:{t['id']}") for row in msg.components for x in row.children):
                        await msg.edit(content=None,embed=ticket_embed(t,r),view=ticket_controls(t['id'],t));break
            new={**d,'support_roles':[str(role.id) for role in targets],'ticket_ping_role':str(assigned[key].id)}
            if r['id'] in PRODUCT_CATEGORIES:new['questions']=order_questions(PRODUCT_CATEGORIES[r['id']])
            if new!=d and not await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':new}):raise RuntimeError('Ticket-Kategorie gleichzeitig verändert')
        for n,transform in ((30,support_panel),(34,shop_panel)):
            r=await self.record(record_id(n),'panels');d=r['data'];new=transform(d)
            if not d.get('message_id') or not d.get('channel_id'):raise ValueError('Panel ist noch nicht veröffentlicht')
            c=await self.channel(d['channel_id'])
            msg=await c.fetch_message(int(d['message_id']))
            if msg.author.id!=self.user.id:raise ValueError('Fremdes Panel wird nicht verändert')
            await self.edit_panel(msg,new)
            if new!=d and not await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':new}):raise RuntimeError('Panel gleichzeitig verändert')
        settings=await self.record(SETTINGS)
        new={**settings['data'],'studio_ticket_v4':'ready','studio_ticket_v5':'ready','studio_ticket_v6':'ready','studio_ticket_v7':'ready','studio_ticket_v8':'ready','ticket_reviews_only':True,'ticket_team_roles':{key:str(role.id) for key,role in assigned.items()}}
        if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{settings['version']}",{'data':new}):raise RuntimeError('Einstellungen gleichzeitig verändert')
        log.info('LiveryLab ticket teams, controls and panels configured')
    async def shop_manage_menu(self,i,id):
        await self.order_work_button(i,f'{id}:open')
    async def refresh_ticket_card(self,c,t,category):
        from studio_store import order_layout
        ids={f"nova:ticket_claim:{t['id']}",f"nova:order_manage:{t['id']}",f"nova:order_info:{t['id']}:progress",f"nova:order_work:{t['id']}:open"}
        ids.update(x.replace('nova:','ll10:',1) for x in list(ids))
        for prefix in ('nova','ll10'):
            ids.update(f"{prefix}:order_dev:{t['id']}:{action}" for action in ('ready','request','money','deliver','close'))
            ids.add(f"{prefix}:order_work:{t['id']}:offer")
        def recognized(items):
            return any(getattr(x,'custom_id',None) in ids or recognized(getattr(x,'children',[])) for x in items)
        matches=[]
        async for msg in c.history(limit=100,oldest_first=True):
            if msg.author.id==self.user.id and recognized(msg.components):matches.append(msg)
        if is_shop_ticket(t):
            if matches:
                if matches[0].attachments:raise ValueError('Bestellkarte mit Anhängen benötigt manuelle Migration')
                if matches[0].flags.components_v2:await matches[0].edit(view=order_layout(t),allowed_mentions=discord.AllowedMentions.none())
                else:await matches[0].edit(content=None,embeds=[],view=order_layout(t),allowed_mentions=discord.AllowedMentions.none())
                for msg in matches[1:]:
                    if not msg.attachments:await msg.delete()
            else:await c.send(view=order_layout(t),allowed_mentions=discord.AllowedMentions.none())
        elif matches:
            if matches[0].flags.components_v2:
                # A legacy V2 message cannot be converted back to an embed.
                await matches[0].edit(view=discord.ui.LayoutView(timeout=None).add_item(discord.ui.TextDisplay('Diese Ticketsteuerung wurde ersetzt. Bitte die neue Nachricht verwenden.')))
                await c.send(embed=ticket_embed(t,category),view=ticket_controls(t['id'],t),allowed_mentions=discord.AllowedMentions.none())
            else:await matches[0].edit(embed=ticket_embed(t,category),view=ticket_controls(t['id'],t))
        else:await c.send(embed=ticket_embed(t,category),view=ticket_controls(t['id'],t))
    async def studio_ticket_name_sync(self):
        if self.guild_id!=GUILD or getattr(self,'_typed_ticket_names_ready',False):return
        from studio_store import typed_ticket_name,ticket_name_prefix
        rows=await self.fetch_all('tickets','status=in.(open,claimed)&channel_id=not.is.null&order=id')
        failed=False
        for row in rows:
            try:
                async with self.locks.setdefault(f"ticket-action:{row['id']}",asyncio.Lock()):
                    found=await self.db.get('tickets',f"id=eq.{row['id']}&limit=1")
                    if not found or found[0]['status'] not in ('open','claimed'):continue
                    current=found[0]
                    c=await self.channel(current['channel_id'])
                    if not isinstance(c,discord.TextChannel) or c.guild.id!=GUILD or c.permissions_for(c.guild.default_role).view_channel:continue
                    meta=dict(current.get('metadata') or {})
                    naming=meta.get('ticket_channel_naming')
                    if not naming:
                        prefix,number=await self.reserve_ticket_channel_number(current['category_id'])
                        naming={'prefix':prefix,'number':number}
                        meta['ticket_channel_naming']=naming
                        if not await self.db.patch('tickets',f"id=eq.{current['id']}&status=eq.{current['status']}",{'metadata':meta}):
                            failed=True;continue
                    name=typed_ticket_name(naming['prefix'],naming['number'])
                    if c.name!=name:
                        await c.edit(name=name,reason='LiveryLab Ticket-Namensformat')
            except discord.NotFound:continue
            except Exception:
                failed=True
                log.exception('Ticketname konnte nicht aktualisiert werden: %s',row['id'])
        self._typed_ticket_names_ready=not failed

    async def studio_shop_card_migrate(self):
        if self.guild_id!=GUILD or getattr(self,'_shop_cards_v96',False):return
        rows=await self.store_orders(True)
        for row in rows:
            if not row.get('channel_id'):continue
            async with self.locks.setdefault(f"ticket-action:{row['id']}",asyncio.Lock()):
                current=(await self.db.get('tickets',f"id=eq.{row['id']}&limit=1"))[0]
                if current['status'] not in ('open','claimed'):continue
                try:c=await self.channel(current['channel_id'])
                except discord.NotFound:continue
                from studio_store import shop_channel_name
                from studio_verify import MEMBER
                member=self.guild().get_role(MEMBER)
                if c.permissions_for(self.guild().default_role).view_channel or member and c.permissions_for(member).view_channel:raise ValueError('Shop-Kanal nicht privat')
                for role in await self.shop_developer_roles():
                    ow=c.overwrites_for(role)
                    if not ow.view_channel or not ow.send_messages or not ow.read_message_history:
                        ow.view_channel=True;ow.send_messages=True;ow.read_message_history=True
                        await c.set_permissions(role,overwrite=ow,reason='LiveryLab Entwickleraufträge')
                meta=dict(current['metadata']);order=dict(meta['shop_order'])
                if not order.get('shop_number') and not completed_order(current):
                    week,number=await self.reserve_shop_number()
                    order.update(shop_week=week,shop_number=number)
                    try:order['customer_username']=(await self.fetch_user(int(current['user_id']))).name
                    except discord.HTTPException:pass
                    meta['shop_order']=order
                    if not await self.db.patch('tickets',f"id=eq.{current['id']}&status=eq.{current['status']}",{'metadata':meta}):raise RuntimeError('Bestellung gleichzeitig geändert')
                    current={**current,'metadata':meta}
                if order.get('shop_number') and not meta.get('ticket_channel_naming') and c.name==f"ticket-{current['id']}":
                    await c.edit(name=shop_channel_name(order['shop_number']),topic=f"LiveryLab Shop · {order['shop_week']} · NOVA-{current['id']:04d}",reason='LiveryLab Shop-Namensformat')
                await self.refresh_ticket_card(c,current,await self.record(current['category_id'],'ticket_categories'))
        self._shop_cards_v96=True
    async def ticket_channel_deleted(self,channel_id):
        rows=await self.db.get('tickets',f'channel_id=eq.{int(channel_id)}&limit=10')
        for row in rows:
            tid=row['id']
            async with self.locks.setdefault(f'ticket-action:{tid}',asyncio.Lock()):
                current=await self.db.get('tickets',f'id=eq.{tid}&channel_id=eq.{int(channel_id)}&limit=1')
                if not current:continue
                t=current[0];meta=dict(t.get('metadata') or {})
                if meta.get('channel_deleted') and t['status']=='archived':continue
                meta.pop('handoff',None);meta.pop('channel_cleanup_requested',None);meta.update(channel_deleted=True,removed_from_active=True)
                now=datetime.now(timezone.utc).isoformat()
                changed=await self.db.patch('tickets',f'id=eq.{tid}&channel_id=eq.{int(channel_id)}',{'status':'archived','assigned_to':None,'closed_at':t.get('closed_at') or now,'close_reason':t.get('close_reason') or 'Discord-Kanal gelöscht','metadata':meta})
                if changed:await self.event_log('Ticketkanal gelöscht / archiviert',{'ticket_id':tid,'channel_id':str(channel_id),'status':'archived'})
    async def ticket_channel_cleanup(self):
        if self.guild_id!=GUILD:return
        # Explicit reset requests use recorded channel IDs only. Never delete untracked channels.
        rows=await self.db.get('tickets','status=eq.archived&metadata->>channel_cleanup_requested=eq.true&limit=100')
        for t in rows:
            cid=t.get('channel_id')
            if not cid:continue
            try:c=await self.channel(cid)
            except discord.NotFound:pass
            else:
                if not isinstance(c,discord.TextChannel):raise ValueError('Ticket-Kanal ist kein Textkanal')
                await c.delete(reason=f'LiveryLab: ausdrücklich angeforderter Ticket-Reset #{t["id"]}')
            await self.ticket_channel_deleted(cid)
        # Also recover deletions that happened while the bot was offline.
        active=await self.fetch_all('tickets','status=in.(open,claimed,closed)&channel_id=not.is.null&order=id')
        for t in active:
            cid=t.get('channel_id')
            if not cid:continue
            # A cache miss or an unknown Discord channel type does not establish deletion.
            if self.guild().get_channel(int(cid)) is not None:continue
            try:
                await self.channel(cid)
            except discord.NotFound:
                await self.ticket_channel_deleted(cid)
            except (discord.HTTPException,discord.InvalidData,ValueError):
                log.warning('Ticketkanal %s konnte nicht sicher geprüft werden; Datensatz bleibt erhalten',cid)
    async def studio_ticket_v10_sync(self):
        if self.guild_id!=GUILD:return
        # Refresh existing support control cards once per process; preserve ticket content.
        if not getattr(self,'_ticket_v108_ready',False):
            rows=await self.fetch_all('tickets','status=in.(open,claimed)&channel_id=not.is.null&order=id')
            failed=False
            for row in rows:
                try:
                    async with self.locks.setdefault(f"ticket-action:{row['id']}",asyncio.Lock()):
                        current=await self.db.get('tickets',f"id=eq.{row['id']}&limit=1")
                        if not current or current[0]['status'] not in ('open','claimed'):continue
                        t=current[0]
                        await self.refresh_ticket_card(await self.channel(t['channel_id']),t,await self.record(t['category_id'],'ticket_categories'))
                except discord.NotFound:continue
                except Exception:
                    failed=True
                    log.exception('Ticketsteuerung konnte nicht migriert werden: %s',row['id'])
            self._ticket_v10_ready=not failed

    async def studio_closed_ticket_cleanup(self):
        if self.guild_id!=GUILD:return
        rows=await self.fetch_all('tickets','status=eq.closed&channel_id=not.is.null&order=id')
        for row in rows:
            tid=row['id']
            try:
                async with self.locks.setdefault(f'ticket-action:{tid}',asyncio.Lock()):
                    current=await self.db.get('tickets',f'id=eq.{tid}&status=eq.closed&limit=1')
                    if not current:continue
                    t=current[0];meta=dict(t.get('metadata') or {})
                    if is_shop_ticket(t) and paid_order(t) and not completed_order(t):continue
                    if review_window_open(t):continue
                    if (meta.get('ticket_review') or {}).get('state') in ('pending','sending','needs_review'):continue
                    # Only remove a closed, recorded channel after a transcript exists.
                    transcripts=await self.db.get('transcripts',f'ticket_id=eq.{tid}&select=id,path&limit=1')
                    if not transcripts or not transcripts[0].get('path'):continue
                    try:c=await self.channel(t['channel_id'])
                    except discord.NotFound:pass
                    else:
                        if not isinstance(c,discord.TextChannel):raise ValueError('Ticketkanal ist kein Textkanal')
                        if c.permissions_for(c.guild.default_role).view_channel:raise ValueError('Ticketkanal ist nicht privat')
                        await c.delete(reason=f'LiveryLab: geschlossenes Ticket #{tid}, Transkript gespeichert')
                    meta.pop('handoff',None);meta.update(channel_deleted=True,removed_from_active=True)
                    await self.db.patch('tickets',f'id=eq.{tid}&status=eq.closed&channel_id=eq.{t["channel_id"]}',{'status':'archived','assigned_to':None,'metadata':meta})
                    await self.event_log('Ticket automatisch entfernt',{'ticket_id':tid,'status':'archived'})
            except Exception:log.exception('Automatische Ticketlöschung ausstehend: %s',tid)
    async def ticket_staff(self,member,category):
        return not member.bot and (await self.team(member) or bool(set(map(str,category['data'].get('support_roles',[]))).intersection(str(r.id) for r in member.roles)))
    async def ticket_admin(self,member):
        if member.bot:return False
        if member.id==self.owner_id or member.guild_permissions.administrator or any(r.id in ADMIN_IDS for r in member.roles) or (hasattr(self,'is_owner_member') and await self.is_owner_member(member)):return True
        rid=self.config.get('settings',{}).get('ticket_team_roles',{}).get('admin')
        return bool(rid and any(str(r.id)==rid for r in member.roles))
    async def interaction_ticket(self,i,tid,*,repair_controls=False):
        if i.guild_id!=self.guild_id or not i.channel_id:
            raise ValueError('Falscher Ticketserver')
        cid=str(i.channel_id)
        rows=await self.db.get('tickets',f'id=eq.{int(tid)}&channel_id=eq.{cid}&limit=1')
        if rows:return rows[0]
        # Only recover a stale, non-confirmation control authored by this bot.
        # Never route a handoff confirmation or payment token to a different ticket.
        if repair_controls and i.message and i.message.author.id==self.user.id and i.message.channel.id==i.channel_id:
            candidates=await self.db.get('tickets',f'channel_id=eq.{cid}&status=in.(open,claimed,closed)&limit=2')
            if len(candidates)==1:
                t=candidates[0]
                log.warning('Veralteter Ticketbutton %s im Kanal %s; aktuelles Ticket %s',tid,cid,t['id'])
                try:
                    category=await self.record(t['category_id'],'ticket_categories')
                    await self.refresh_ticket_card(await self.channel(cid),t,category)
                    # Remove only the stale controls from this bot-owned message.
                    # Preserve its original text, embeds and attachments.
                    if i.message.flags.components_v2:
                        notice=discord.ui.LayoutView.from_message(i.message,timeout=None)
                        for item in notice.walk_children():
                            if isinstance(item,(discord.ui.Button,discord.ui.Select,discord.ui.UserSelect)):item.disabled=True
                        await i.message.edit(view=notice)
                    else:
                        await i.message.edit(view=None)
                except Exception:
                    log.exception('Ticketkarte konnte nicht repariert werden')
                    raise ValueError('Ticketsteuerung konnte nicht aktualisiert werden. Bitte das Team informieren.') from None
                raise ValueError('Ticketbuttons wurden aktualisiert. Bitte erneut auf den aktuellen Button klicken.')
        raise ValueError('Kein passendes Ticket in diesem Kanal gefunden. Bitte die aktuelle Ticketnachricht verwenden.')
    async def ticket_special(self,i,action,target):
        tid_s,_,token=target.partition(':');tid=int(tid_s)
        await i.response.defer(ephemeral=True)
        async with self.locks.setdefault(f'ticket-action:{tid}',asyncio.Lock()):
            t=await self.interaction_ticket(i,tid,repair_controls=action=='handoff' and not token)
            category=await self.record(t['category_id'],'ticket_categories')
            staff=await self.ticket_staff(i.user,category)
            admin=await self.ticket_admin(i.user)
            owner=t.get('assigned_to')==str(i.user.id)
            c=await self.channel(t['channel_id']);meta=dict(t.get('metadata') or {})
            if action in ('payment','payment_confirm','payment_finish','payment_finish_confirm'):
                await self.confirm_payment(i,t,category,action,token);return
            if action in ('complete','complete_confirm'):
                if i.user.bot or str(i.user.id)==str(t['user_id']) and i.user.id!=self.guild().owner_id or not is_shop_ticket(t) or not (admin or str((meta.get('shop_order') or {}).get('developer_id'))==str(i.user.id) and await self.store_developer(await self.guild().fetch_member(i.user.id),t)):raise ValueError('Nur der zugewiesene Developer oder Administration')
                if t['status'] not in ('open','claimed'):raise ValueError('Bestellung zuerst wieder öffnen')
                if completed_order(t):
                    await self.ticket_review_prompt(c,t);await i.followup.send('Kauf bereits abgeschlossen.',ephemeral=True);return
                if not paid_order(t):raise ValueError('Bitte zuerst den tatsächlichen Zahlungseingang bestätigen')
                from studio_orders import agreed_price
                agreed_price(meta['shop_order'])
                if action=='complete':
                    view=discord.ui.View(timeout=None);view.add_item(discord.ui.Button(label='Kaufabschluss bestätigen',emoji='✅',style=discord.ButtonStyle.success,custom_id=f'll10:ticket_complete_confirm:{tid}:{i.user.id}'))
                    await i.followup.send('Nur bestätigen, wenn die Zahlung geprüft und die vereinbarte Leistung übergeben wurde. Der Kunde erhält danach eine freiwillige Bewertungsanfrage.',view=view,ephemeral=True);return
                if token!=str(i.user.id):raise ValueError('Diese Bestätigung ist nicht für dich')
                order=dict(meta['shop_order']);cfg=await self.store_settings();order.update(auto_close=True,completed_at=datetime.now(timezone.utc).isoformat(),completed_by=str(i.user.id),support_until=(datetime.now(timezone.utc)+timedelta(days=int(cfg['support_days']))).isoformat());meta['shop_order']=order
                if not await self.db.patch('tickets',f"id=eq.{tid}&status=eq.{t['status']}",{'metadata':meta}):raise ValueError('Ticket gleichzeitig verändert')
                t={**t,'metadata':meta}
                await self.event_log(f'Ticket {tid}: Kauf abgeschlossen',{'ticket_id':tid,'actor':str(i.user.id),'package':order['package']})
                try:await self.grant_customer_role(t)
                except Exception:log.exception('Kundenrolle wird erneut versucht')
                await self.event_log(f'Ticket {tid}: Übergabe',{'ticket_id':tid,'actor':str(i.user.id),'status':'abgeschlossen'})
                try:await self.ticket_review_prompt(c,t)
                except Exception:
                    log.exception('Bewertungsanfrage wird erneut versucht')
                    await i.followup.send('✅ Kauf gespeichert. Bewertungsanfrage konnte noch nicht gesendet werden; der Bot versucht es erneut.',ephemeral=True)
                else:await i.followup.send('✅ Kauf abgeschlossen. Bewertungsanfrage im Ticket gesendet.',ephemeral=True)
                await self.order_notify(t,'Dein Auftrag wurde übergeben und abgeschlossen. Vielen Dank für deine Bestellung bei LiveryLab! Deine freiwillige Bewertung kannst du im Bestellticket abgeben.',final=True)
                await self.refresh_ticket_card(c,t,category);return
            if is_shop_ticket(t) and action.startswith('handoff'):raise ValueError('Bestellungen werden über Entwicklerzuweisung verwaltet')
            if action=='handoff':
                if not staff or not owner or t['status']!='claimed':raise ValueError('Nur der aktuelle Bearbeiter kann ein geclaimtes Ticket weitergeben')
                view=discord.ui.View(timeout=None)
                view.add_item(discord.ui.UserSelect(placeholder='Neues Teammitglied auswählen',min_values=1,max_values=1,custom_id=f'll10:ticket_handoff_pick:{tid}'))
                await i.followup.send('Wähle die Person aus. Sie muss die Übergabe bestätigen.',view=view,ephemeral=True);return
            if action=='handoff_pick':
                if not staff or not owner or t['status']!='claimed':raise ValueError('Du bist nicht mehr der Bearbeiter')
                values=i.data.get('values',[])
                if len(values)!=1:raise ValueError('Bitte eine Person auswählen')
                recipient=await self.guild().fetch_member(int(values[0]))
                if recipient.id==i.user.id or str(recipient.id)==t['user_id'] or not await self.ticket_staff(recipient,category) or not c.permissions_for(recipient).view_channel:raise ValueError('Diese Person ist nicht für das Ticket zuständig')
                token=uuid.uuid4().hex;meta['handoff']={'token':token,'from':str(i.user.id),'to':str(recipient.id),'expires_at':(datetime.now(timezone.utc)+timedelta(hours=24)).isoformat()}
                if not await self.db.patch('tickets',f"id=eq.{tid}&status=eq.claimed&assigned_to=eq.{i.user.id}",{'metadata':meta}):raise ValueError('Ticket gleichzeitig verändert')
                view=discord.ui.View(timeout=None)
                for label,a,style in [('Annehmen','accept',3),('Ablehnen','decline',4)]:
                    view.add_item(discord.ui.Button(label=label,style=discord.ButtonStyle(style),custom_id=f'll10:ticket_handoff_{a}:{tid}:{token}'))
                await c.send(content=recipient.mention,embed=discord.Embed(title='🔄 Ticket-Übergabe',description=f'{i.user.mention} möchte dir Ticket #{tid} übergeben. Du hast 24 Stunden, um zu bestätigen.',color=9133302),view=view,allowed_mentions=discord.AllowedMentions(users=[recipient],roles=False,everyone=False))
                await i.followup.send('Übergabe angefragt. Bis zur Annahme bleibt das Ticket bei dir.',ephemeral=True);return
            if action in ('handoff_accept','handoff_decline'):
                if not staff or not active_handoff(t,token,i.user.id):raise ValueError('Übergabe ist nicht für dich bestimmt oder nicht mehr gültig')
                meta.pop('handoff',None);patch={'metadata':meta}
                if action=='handoff_accept':
                    if not c.permissions_for(i.user).view_channel:raise ValueError('Du hast keinen Ticketzugriff')
                    patch.update(assigned_to=str(i.user.id),claimed_at=datetime.now(timezone.utc).isoformat())
                if not await self.db.patch('tickets',f"id=eq.{tid}&status=eq.claimed&assigned_to=eq.{t['assigned_to']}&metadata->handoff->>token=eq.{token}",patch):raise ValueError('Übergabe wurde bereits geändert')
                await self.refresh_ticket_card(c,{**t,**patch},category)
                await c.send(f"🔄 Ticket #{tid}: "+(f'übernommen von {i.user.mention}.' if action=='handoff_accept' else 'Übergabe abgelehnt; bisheriger Bearbeiter bleibt zuständig.'),allowed_mentions=discord.AllowedMentions.none())
                await self.event_log(f'Ticket {tid}: {action}',{'ticket_id':tid,'actor':str(i.user.id),'previous_assignee':t['assigned_to']})
                await i.followup.send('Übergabe bestätigt.' if action=='handoff_accept' else 'Übergabe abgelehnt.',ephemeral=True);return
            if action in ('delete_prompt','delete_confirm'):
                if not staff or not (admin or owner or not t.get('assigned_to')):raise ValueError('Nur der Bearbeiter oder die Administration darf löschen')
                if t['status'] not in ('closed','archived'):raise ValueError('Ticket zuerst schließen, damit das Transkript gespeichert wird')
                if review_window_open(t):raise ValueError('Kunde hat noch 24 Stunden nach Abschluss Zeit für seine freiwillige Bewertung')
                if action=='delete_prompt':
                    view=discord.ui.View(timeout=None);view.add_item(discord.ui.Button(label='Endgültig löschen',style=discord.ButtonStyle.danger,custom_id=f'll10:ticket_delete_confirm:{tid}:{i.user.id}'))
                    await i.followup.send('Ticketkanal dauerhaft löschen? Das gespeicherte Transkript bleibt erhalten.',view=view,ephemeral=True);return
                if token!=str(i.user.id):raise ValueError('Bestätigung ist nicht für dich')
                if t['status']=='closed' and not await self.db.patch('tickets',f'id=eq.{tid}&status=eq.closed',{'status':'archived'}):raise ValueError('Ticket gleichzeitig geändert')
                await c.delete(reason=f'LiveryLab Ticket #{tid} gelöscht durch {i.user.id}')
                meta.pop('handoff',None);meta.update(channel_deleted=True,removed_from_active=True)
                await self.db.patch('tickets',f'id=eq.{tid}&status=eq.archived',{'metadata':meta,'assigned_to':None})
                await self.event_log(f'Ticket {tid}: delete',{'ticket_id':tid,'actor':str(i.user.id)})
                await i.followup.send('Ticket gelöscht; Transkript bleibt gespeichert.',ephemeral=True);return
            raise ValueError('Unbekannte Ticketaktion')
