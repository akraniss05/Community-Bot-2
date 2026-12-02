"""Private Discord event logs with persistent outbox; no chat contents or secrets."""
import asyncio,logging,uuid
from datetime import datetime,timezone,timedelta
import discord
from studio_launch import GUILD,SETTINGS
from studio_verify import MEMBER,HONEYPOT
from studio_roles import MOD,ADMIN,ADMIN_TEAM,DEV_TEAM
log=logging.getLogger('novalab')
CATEGORY=1576520885580603453
SPECS={
'server':('📑｜𝘀𝗲𝗿𝘃𝗲𝗿-𝗹𝗼𝗴𝘀',1576520887098675321,0x4936A8),
'ticket':('🎫｜𝘁𝗶𝗰𝗸𝗲𝘁-𝗹𝗼𝗴𝘀',1576520888931721286,0x6353BD),
'security':('🛡️｜𝘀𝗶𝗰𝗵𝗲𝗿𝗵𝗲𝗶𝘁𝘀-𝗹𝗼𝗴𝘀',1576520890395398164,0xD7263D),
'mod':('⚖️｜𝗺𝗼𝗱-𝗹𝗼𝗴𝘀',None,0x3747A6),
'shop':('🛍️｜𝘀𝗵𝗼𝗽-𝗹𝗼𝗴𝘀',None,0x2F8C91),
'payment':('💳｜𝘇𝗮𝗵𝗹𝘂𝗻𝗴𝘀-𝗹𝗼𝗴𝘀',None,0x22C55E),
'application':('📝｜𝗯𝗲𝘄𝗲𝗿𝗯𝘂𝗻𝗴𝘀-𝗹𝗼𝗴𝘀',None,0xEC4899),
'developer':('💻｜𝗱𝗲𝘃𝗲𝗹𝗼𝗽𝗲𝗿-𝗹𝗼𝗴𝘀',None,0x8B5CF6)}
LOG_LABELS={'server':'Server','ticket':'Tickets','security':'Sicherheit','mod':'Moderation','shop':'Shop (nur Abschlussdatensätze)','payment':'Zahlungen','application':'Bewerbungen','developer':'Developer'}
MOD_ACTIONS={'kick':'Kick','ban':'Bann','unban':'Entbannung','member_prune':'Mitgliederbereinigung','message_delete':'Moderative Nachrichtenlöschung','message_bulk_delete':'Massenlöschung','member_move':'Sprachkanal-Verschiebung','member_disconnect':'Sprachkanal-Trennung'}
SERVER_ACTIONS={'role_create','role_delete','role_update','member_role_update','channel_create','channel_delete','channel_update','overwrite_create','overwrite_update','overwrite_delete','guild_update','emoji_create','emoji_delete','emoji_update','invite_create','invite_delete','webhook_create','webhook_delete','webhook_update','bot_add'}
SECURITY_ACTIONS={'bot_add','webhook_create','webhook_delete','webhook_update','overwrite_create','overwrite_update','overwrite_delete','role_delete','channel_delete'}
SAFE_FIELDS={'user_id':'Mitglied','actor_id':'Ausgeführt von','actor':'Akteur (ID)','owner':'Bestätigt von','channel_id':'Kanal','message_id':'Nachricht-ID','ticket_id':'Ticket-ID','audit_entry_id':'Audit-ID','target_id':'Ziel-ID','count':'Anzahl','window':'Zeitraum (Sek.)','type':'Aktion','status':'Status','decision':'Entscheidung','added':'Rollen hinzugefügt','removed':'Rollen entfernt','roles':'Rollen','previous_assignee':'Vorheriger Bearbeiter','developer_id':'Entwickler','amount_cents':'Betrag (Cent)','method':'Zahlungsmethode','progress':'Fortschritt (%)','order_number':'Bestellnummer','product':'Produkt','package':'Paket','campaign_id':'Kampagne','session_id':'Bewerbung-ID','offer_id':'Angebot-ID','deleted':'Gelöscht','trigger':'Auslöser','remaining_privileged':'Kritische Rechte verbleiben','urgent':'Dringend','giveaway':'Giveaway','state':'Status','until':'Timeout bis','source':'Quelle','actions':'Aktivitäten','confirmed_by':'Bestätigt von','price_cents':'Preis (Cent)','name':'Name','event':'Ereignis'}
def route(name):
    n=name.casefold()
    if any(x in n for x in ('honeypot','anti-nuke','raid','abuse','sicherheit','nachricht gefiltert','verifizierung fehlgeschlagen')):return 'security'
    if any(x in n for x in ('zahlung','geld erhalten','kundenrolle vergeben')):return 'payment'
    if 'bewerbung' in n:return 'application'
    if any(x in n for x in ('entwickler','fortschritt','developer','warteschlange')):return 'developer'
    if any(x in n for x in ('bestellung','shop','zahlung','angebot','kauf abgeschlossen','giveaway','gutschein','empfehlung','portfolio','bewertung','store','übergabe abgeschlossen')):return 'shop'
    if n.startswith('ticket'):return 'ticket'
    if any(x in n for x in ('moderation','bann','kick','mute','timeout','verwarnung','moderative','massenlöschung')):return 'mod'
    return 'server'
def audit_kind(entry):
    a=entry.action.name
    if a=='member_update':
        before=getattr(entry.before,'timed_out_until',None);after=getattr(entry.after,'timed_out_until',None)
        if before!=after:return 'mod',('Timeout / Mute' if after else 'Timeout aufgehoben')
        for k in ('mute','deaf'):
            if getattr(entry.before,k,None)!=getattr(entry.after,k,None):return 'mod','Voice '+k
        return None
    if a in MOD_ACTIONS:return 'mod',MOD_ACTIONS[a]
    if a=='role_update':
        before=getattr(entry.before,'permissions',None);after=getattr(entry.after,'permissions',None)
        if after and any(getattr(after,k,False) and not getattr(before,k,False) for k in ('administrator','manage_roles','manage_guild','manage_channels','ban_members','kick_members','manage_webhooks')):return 'security','Audit · Kritische Rechte hinzugefügt'
    if a in SECURITY_ACTIONS:return 'security','Audit · '+a
    if a in SERVER_ACTIONS:return 'server','Audit · '+a
    return None
def allowed_log_roles(key,settings):
    ids={ADMIN,ADMIN_TEAM}
    if key=='developer':ids.add(DEV_TEAM)
    if key in ('mod','server','security'):
        ids.add(MOD)
        jr=settings.get('studio_rank_ids',{}).get('Junior Mod')
        if jr:ids.add(int(jr))
    return ids
def log_embed(row):
    d=row['data'];key=d['_log_route']
    embed=discord.Embed(title=str(row['name'])[:256],color=SPECS[key][2])
    for k,label in SAFE_FIELDS.items():
        val=d.get(k)
        if val is None or val==[]:continue
        if isinstance(val,list):val=', '.join(map(str,val))
        elif isinstance(val,dict):continue
        else:val=str(val)
        embed.add_field(name=label,value=discord.utils.escape_mentions(val)[:400],inline=True)
        if len(embed.fields)>=12:break
    embed.set_footer(text='NovaLab Logs • '+str(row['id']))
    if d.get('_logged_at'):
        try:embed.timestamp=datetime.fromisoformat(d['_logged_at'])
        except ValueError:pass
    return embed
class StudioLogs:
    async def studio_log_setup(self):
        if self.guild_id!=GUILD:return
        r=await self.record(SETTINGS);d=r['data'];g=self.guild()
        if d.get('logs_setup_v2')=='ready':return
        channels=await g.fetch_channels();parent=next((x for x in channels if x.id==CATEGORY and isinstance(x,discord.CategoryChannel)),None)
        if not parent:raise ValueError('Log-Kategorie fehlt')
        roles={x.id:x for x in await g.fetch_roles()};ids=dict(d.get('log_channel_ids',{}))
        if not g.me.guild_permissions.manage_channels or not g.me.guild_permissions.manage_roles:raise ValueError('Bot benötigt Kanal- und Rollenverwaltung')
        for key,(name,fixed,_) in SPECS.items():
            target=ids.get(key) or fixed
            matches=[c for c in channels if isinstance(c,discord.TextChannel) and c.category_id==CATEGORY and (str(c.id)==str(target) or c.name==name)]
            if len(matches)>1:raise ValueError('Logkanal nicht eindeutig: '+key)
            c=matches[0] if matches else None
            if fixed and (not c or c.id!=fixed):raise ValueError('Bestehender Logkanal fehlt: '+key)
            ow={g.default_role:discord.PermissionOverwrite(view_channel=False,send_messages=False),g.me:discord.PermissionOverwrite(view_channel=True,send_messages=True,read_message_history=True)}
            for rid in allowed_log_roles(key,d):
                if rid in roles:ow[roles[rid]]=discord.PermissionOverwrite(view_channel=True,read_message_history=True,send_messages=False,create_public_threads=False,create_private_threads=False,send_messages_in_threads=False)
            if c:
                if c.overwrites!=ow:await c.edit(overwrites=ow,reason='NovaLab private Log-Berechtigungen')
            else:c=await g.create_text_channel(name,category=parent,overwrites=ow,topic='NovaLab Studios • private '+key+' Logs',reason='NovaLab Logs')
            ids[key]=str(c.id)
            r=await self.record(SETTINGS)
            if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**r['data'],'log_channel_ids':ids}}):raise RuntimeError('Log-Konfiguration gleichzeitig geändert')
        r=await self.record(SETTINGS)
        if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**r['data'],'logs_setup_v1':'ready','logs_setup_v2':'ready'}}):raise RuntimeError('Log-Konfiguration gleichzeitig geändert')
        await self.refresh()
    async def is_shop_log_channel(self,cid):
        rows=await self.db.get('tickets',f'channel_id=eq.{int(cid)}&limit=1')
        return bool(rows and (rows[0].get('metadata') or {}).get('shop_order',{}).get('source')=='price_panel')
    async def log_event(self,name,data,*,key=None,audit_id=None,discord_already=False):
        if self.guild_id!=GUILD or not self.config.get('security',{}).get('logging_enabled'):return
        key=key or route(name)
        if key in set(self.mod('logging').get('disabled_categories',[])) if hasattr(self,'mod') else False:return
        internal=key=='shop'
        if key in ('ticket','server') and data.get('ticket_id') is not None:
            rows=await self.db.get('tickets',f"id=eq.{int(data['ticket_id'])}&limit=1")
            internal=bool(rows and (rows[0].get('metadata') or {}).get('shop_order',{}).get('source')=='price_panel')
        payload={**data,'_log_route':key,'_log_delivery':'internal' if internal else 'direct' if discord_already else 'pending','_logged_at':datetime.now(timezone.utc).isoformat()}
        row={'kind':'logs','name':name,'data':payload}
        if audit_id is not None:
            row['id']=str(uuid.uuid5(uuid.NAMESPACE_URL,'novalab:audit:'+str(audit_id)))
            async with self.locks.setdefault('log:audit',asyncio.Lock()):
                if await self.db.get('records',f"id=eq.{row['id']}&limit=1"):return
                await self.db.insert('records',row)
        else:await self.db.insert('records',row)
    async def studio_log_flush(self):
        if self.guild_id!=GUILD:return
        settings=self.config.get('settings',{})
        if settings.get('logs_setup_v1')!='ready':return
        rows=[]
        for key in SPECS:
            rows.extend(await self.db.get('records',f'kind=eq.logs&data->>_log_route=eq.{key}&data->>_log_delivery=in.(pending,sending)&order=created_at.asc&limit=12'))
        if not rows:return
        g=self.guild();roles=await g.fetch_roles();channels={str(c.id):c for c in await g.fetch_channels()};usable={}
        for key,cid in settings.get('log_channel_ids',{}).items():
            c=channels.get(cid)
            if key not in SPECS or not isinstance(c,discord.TextChannel) or c.category_id!=CATEGORY or c.permissions_for(g.default_role).view_channel:continue
            allowed=allowed_log_roles(key,settings)
            if any(not r.permissions.administrator and r not in g.me.roles and r.id not in allowed and c.permissions_for(r).view_channel for r in roles):continue
            if any(isinstance(target,discord.Object) and ow.view_channel is True or isinstance(target,discord.Member) and target.id not in (g.owner_id,g.me.id) and not target.guild_permissions.administrator and ow.view_channel is True for target,ow in c.overwrites.items()):continue
            if c.permissions_for(g.me).send_messages and c.permissions_for(g.me).read_message_history:usable[key]=c
        for r in rows:
            d=r['data'];c=usable.get(d['_log_route'])
            try:
                if d['_log_delivery']=='pending':
                    internal=d['_log_route']=='shop'
                    if not internal and d['_log_route'] in ('ticket','server'):
                        if d.get('ticket_id') is not None:
                            matches=await self.db.get('tickets',f"id=eq.{int(d['ticket_id'])}&limit=1")
                            internal=bool(matches and (matches[0].get('metadata') or {}).get('shop_order',{}).get('source')=='price_panel')
                        elif d.get('channel_id'):internal=await self.is_shop_log_channel(d['channel_id'])
                    if internal:
                        await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':{**d,'_log_delivery':'internal'}});continue
                if not c:continue
                if d['_log_delivery']=='sending':
                    marker='NovaLab Logs • '+str(r['id'])
                    found=None
                    async for msg in c.history(limit=100):
                        if msg.author.id==self.user.id and any(e.footer.text==marker for e in msg.embeds):found=msg;break
                    new={**d,'_log_delivery':'sent' if found else 'uncertain'}
                    if found:new['_log_message_id']=str(found.id)
                    await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':new});continue
                changed=await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':{**d,'_log_delivery':'sending'}})
                if not changed:continue
                msg=await c.send(embed=log_embed(r),allowed_mentions=discord.AllowedMentions.none())
                await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{changed[0]['version']}",{'data':{**d,'_log_delivery':'sent','_log_message_id':str(msg.id)}})
            except Exception:log.exception('Log-Zustellung ausstehend: %s',r['id'])
    async def studio_log_audit(self,entry):
        if entry.guild.id!=GUILD:return
        if entry.action.name in ('member_role_update','role_update','role_delete','role_create'):self.team_dirty()
        event=audit_kind(entry)
        if not event:return
        key,name=event
        if entry.user_id==self.user.id:return
        if entry.action.name=='channel_create' and entry.target and (str(getattr(entry.target,'name','')).startswith('shop-bestellung-') or await self.is_shop_log_channel(entry.target.id)):return
        data={'actor_id':str(entry.user_id) if entry.user_id else None,'target_id':str(entry.target.id) if entry.target and hasattr(entry.target,'id') else None,'audit_entry_id':str(entry.id),'type':entry.action.name,'source':'Discord Audit-Log'}
        if entry.action.name=='member_role_update':
            data['added']=[str(r.id) for r in getattr(entry.after,'roles',[])]
            data['removed']=[str(r.id) for r in getattr(entry.before,'roles',[])]
        if entry.action.name=='member_update':
            until=getattr(entry.after,'timed_out_until',None)
            if until:data['until']=until.isoformat()
        await self.log_event(name,data,key=key,audit_id=entry.id)
    async def studio_log_audit_poll(self):
        if self.guild_id!=GUILD or not self.guild().me.guild_permissions.view_audit_log:return
        g=self.guild();cutoff=datetime.now(timezone.utc)-timedelta(minutes=3)
        seen=getattr(self,'_log_audit_seen',{});self._log_audit_seen={k:v for k,v in seen.items() if v>=cutoff}
        async for entry in g.audit_logs(limit=100,after=cutoff,oldest_first=False):
            if entry.id in self._log_audit_seen:continue
            await self.studio_log_audit(entry)
            self._log_audit_seen[entry.id]=entry.created_at
    async def studio_raw_message_log(self,payload,kind):
        if payload.guild_id!=GUILD:return
        cid=str(payload.channel_id);settings=self.config.get('settings',{})
        if cid==str(settings.get('team_channel_id')) and kind=='delete':self.team_dirty()
        if cid==str(HONEYPOT) or cid in settings.get('log_channel_ids',{}).values() or cid==settings.get('store_channel_ids',{}).get('payment_logs'):return
        if kind=='edit' and (not payload.data.get('edited_timestamp') or 'content' not in payload.data):return
        try:c=await self.channel(cid)
        except discord.HTTPException:return
        member=self.guild().get_role(MEMBER)
        key='server'
        if not member or not isinstance(c,discord.TextChannel) or not c.permissions_for(member).view_channel:
            rows=await self.db.get('tickets',f'channel_id=eq.{cid}&select=id&limit=1')
            if not rows:return
            key='ticket'
        else:rows=[]
        data={'channel_id':cid,'source':'Discord Gateway (Verursacher unbekannt)'}
        if rows:data['ticket_id']=rows[0]['id']
        if kind=='bulk':data['count']=len(payload.message_ids)
        else:data['message_id']=str(payload.message_id)
        if kind=='edit':
            author=payload.data.get('author') or {}
            if author.get('bot'):return
            if author.get('id'):data['user_id']=author['id']
        await self.log_event({'delete':'Nachricht gelöscht','bulk':'Nachrichten gesammelt gelöscht','edit':'Nachricht bearbeitet'}[kind],data,key=key)
