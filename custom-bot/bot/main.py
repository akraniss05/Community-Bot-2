from weakref import WeakValueDictionary
import asyncio, os, json, logging, html, io
from datetime import datetime, timezone, timedelta
from collections import defaultdict, deque
from urllib.parse import quote
import discord
from discord.ext import commands, tasks
from dotenv import load_dotenv
from db import Database
from studio_launch import StudioLaunch, GUILD, is_shop_ticket, record_id
from studio_tickets import StudioTickets, ticket_controls, review_window_open, ticket_embed, order_questions
from studio_shop import StudioShop, application_option, PRODUCT_CATEGORIES, order_product, CUSTOM_CATEGORY
from studio_pricing import StudioPricing
from studio_community import StudioCommunity
from studio_panel_layout import StudioPanelLayout, PANEL_KEYS, panel_layout
from studio_i18n import tr,localize_view,localize_embed
from studio_verify import StudioVerify, MEMBER
from studio_orders import StudioOrders, CUSTOMER
from studio_roles import StudioRoles, PROTECTED, privileged_role
from studio_security import StudioSecurity
from studio_giveaways import StudioGiveaways, PRIZES
from studio_team import StudioTeam, FORMS
from studio_store import StudioStore, order_card, shop_channel_name, order_layout, typed_ticket_name, is_ticket_channel_name
from studio_developer import StudioDeveloper
from studio_store_channels import StudioStoreChannels
from studio_store_marketing import StudioStoreMarketing
from studio_logs import StudioLogs
from studio_modules import StudioModules, register_module_commands, MODULE_ACTIONS
from studio_store_center import StudioStoreCenter, OWNER_ONLY_ACTIONS
from core import allowed, snowflake, validate_panel, variables, poll_choices
from features import safe_role, render_variables, due, next_schedule, normalize_answer, ticket_transition, application_transition

load_dotenv()
logging.basicConfig(level=logging.INFO,format='%(asctime)s %(levelname)s %(message)s')
log=logging.getLogger('novalab')
MODULE_INTERVALS={"studio_branding_sync":300,"studio_customer_lookup_setup":300,"dashboard_role_setup":300,"store_customer_backfill":120,"tempvoice_cleanup":300,"automod_sync":60,"ticket_channel_cleanup":120,"studio_shop_panel_sync":300,"studio_community_setup":300,"studio_ticket_setup":300,"studio_shop_refresh":300,"studio_panel_layout_sync":120,"studio_verify_setup":300,"studio_roles_setup":300,"studio_order_finalize":60,"studio_shop_summary_worker":60,"studio_shop_card_migrate":120,"studio_developer_queue_sync":60,"shop_auto_close":20,"studio_security_setup":60,"studio_audit_poll":0,"studio_campaign_worker":0,"studio_team_setup":300,"studio_application_role_retry":60,"studio_team_refresh":0,"studio_log_setup":300,"studio_log_audit_poll":0,"studio_log_flush":0,"store_channel_setup":300,"store_catalog":120,"store_log_worker":60,"store_reminders":300,"studio_cleanup":300,"ticket_review_retry":20,"ticket_review_publish":20,"studio_review_reset_cleanup":60,"studio_public_stats":120,"update_inventory":60,"update_stats":30,"review_requests":60,"scheduled_messages":0,"finish_polls":0,"update_activity":60,"ticket_reminders":60}

class NovaBot(StudioStoreCenter, StudioModules, StudioDeveloper, StudioLogs, StudioStoreMarketing, StudioStoreChannels, StudioStore, StudioTeam, StudioGiveaways, StudioSecurity, StudioRoles, StudioOrders, StudioVerify, StudioPanelLayout, StudioCommunity, StudioPricing, StudioTickets,StudioShop,StudioLaunch,commands.Bot):
    def __init__(self):
        intents=discord.Intents.default();intents.members=True
        intents.presences=os.getenv('ENABLE_PRESENCES','false')=='true'
        intents.message_content=os.getenv('ENABLE_MESSAGE_CONTENT','false')=='true'
        super().__init__(command_prefix=commands.when_mentioned,intents=intents,member_cache_flags=discord.MemberCacheFlags.none(),max_messages=None,allowed_mentions=discord.AllowedMentions.none())
        self.guild_id=snowflake(os.environ['DISCORD_GUILD_ID']);self.owner_id=snowflake(os.environ['DISCORD_OWNER_ID'])
        self.db=Database(os.environ['SUPABASE_URL'],os.environ['SUPABASE_SERVICE_ROLE_KEY']);self.config={};self.spam=defaultdict(deque);self.locks=WeakValueDictionary();self._module_due={};self.stats_names={};self.reaction_roles=[];self.join_times=deque();self.last_raid_alert=0;self.active_activity=None;self.last_ticket_reminders=0;self.last_inventory=None;self.nuke_events=defaultdict(deque);self.nuke_alerts={}
    async def setup_hook(self):
        expected_bot=snowflake(os.getenv('DISCORD_APPLICATION_ID','1576424112480321596'))
        if not self.user or self.user.id!=expected_bot:
            raise RuntimeError('Falscher Discord-Bot: LiveryLab Studio Bot erwartet. Host-Token und DISCORD_APPLICATION_ID prüfen.')
        await self.db.start()
        installation=await self.db.get('installation','select=*')
        if not installation or int(installation[0]['guild_id'])!=self.guild_id or int(installation[0]['owner_discord_id'])!=self.owner_id: raise RuntimeError('Installation und Host-IDs stimmen nicht überein')
        await self.refresh()
        self.tree.copy_global_to(guild=discord.Object(self.guild_id));await self.tree.sync(guild=discord.Object(self.guild_id))
        self.worker.change_interval(seconds=max(15,int(os.getenv('POLL_SECONDS','20'))));self.worker.start()
    async def close(self):
        self.worker.cancel()
        if self.db.session: await self.db.session.close()
        await super().close()
    async def refresh(self):
        rows=await self.db.get('records','kind=in.(welcome,goodbye,security,statistics,settings)&limit=200')
        self.config={r['kind']:r['data'] for r in rows}
        self.reaction_roles=[r['data'] for r in await self.db.get('records','kind=eq.roles&data->>type=eq.reaction&limit=1000') if r['data'].get('enabled',True)]
        try:await self.modules_refresh()
        except Exception:log.exception('LiveryLab-Moduleinstellungen nicht geladen; vorheriger Stand bleibt aktiv')
    async def on_guild_join(self,guild):
        if guild.id!=self.guild_id: await guild.leave()
    async def on_ready(self):
        for g in self.guilds:
            if g.id!=self.guild_id: await g.leave()
        log.info('LiveryLab verbunden | Ticket-System V9.7 | Bot-ID %s',self.user.id)
    async def record(self,id,kind=None):
        rows=await self.db.get('records',f'id=eq.{quote(str(id))}&limit=1')
        if not rows or kind and rows[0]['kind']!=kind: raise ValueError('Datensatz nicht gefunden')
        return rows[0]
    async def team(self,member):
        return member.id==self.owner_id or member.guild_permissions.manage_guild or await self.is_owner_member(member)
    def guild(self):
        g=self.get_guild(self.guild_id)
        if not g: raise ValueError('Zielserver nicht verfügbar')
        return g
    async def channel(self,id):
        c=await self.fetch_channel(snowflake(id))
        if not getattr(c,'guild',None) or c.guild.id!=self.guild_id: raise ValueError('Kanal außerhalb des Zielservers')
        return c
    def message(self,data,member=None):
        if member:data=render_variables(data,member)
        validate_panel(data)
        if self.guild_id==GUILD and data.get('preset_key') in PANEL_KEYS:
            return dict(view=panel_layout(data),allowed_mentions=discord.AllowedMentions.none())
        embeds=[]
        for e in data.get('embeds',[]):
            e=json.loads(json.dumps(e))
            embeds.append(discord.Embed.from_dict(e))
        view=discord.ui.View(timeout=None)
        for idx,b in enumerate(data.get('buttons',[])):
            if b['action']=='link': item=discord.ui.Button(label=b['label'],url=b['url'],emoji=b.get('emoji') or None,row=idx//5)
            else:
                prefix='ll10' if self.guild_id==GUILD and b['action'] in ('ticket','shop') else 'nova'
                custom=f"{prefix}:{b['action']}:{b.get('target','')}"
                if len(custom)>100: raise ValueError('Button-Ziel zu lang')
                style=int(b.get('style',1))
                if style not in (1,2,3,4): raise ValueError('Ungültiger Buttonstil')
                item=discord.ui.Button(label=b['label'],style=discord.ButtonStyle(style),custom_id=custom,emoji=b.get('emoji') or None,row=idx//5)
            view.add_item(item)
        for idx,s in enumerate(data.get('selects',[])):
            options=[discord.SelectOption(label=o['label'],value=o['action']+':'+o['target'],description=o.get('description') or None,emoji=o.get('emoji') or None) for o in s['options']]
            view.add_item(discord.ui.Select(custom_id=f'{"ll10" if self.guild_id==GUILD and any(o["action"]=="ticket" for o in s["options"]) else "nova"}:select:{idx}',placeholder=s.get('placeholder') or 'Bitte auswählen',options=options,row=(len(data.get('buttons',[]))+4)//5+idx))
        return dict(content=data.get('content',''),embeds=embeds,view=view)
    async def welcome(self,member,kind):
        if member.guild.id!=self.guild_id: return
        d=self.config.get(kind,{})
        if not d.get('enabled'): return
        try:
            c=await self.channel(d['channel_id'])
            kwargs=self.message(d,member)
            kwargs['allowed_mentions']=discord.AllowedMentions.none()
            sent=await c.send(**kwargs)
            await self.event_log('Willkommensnachricht gesendet' if kind=='welcome' else 'Abschiedsnachricht gesendet',{'user_id':str(member.id),'channel_id':str(c.id),'message_id':str(sent.id)})
            if kind=='welcome':
                for id in ([] if self.guild_id==GUILD else d.get('role_ids',[])):
                    if self.guild_id==GUILD and privileged_role(id,self.config):continue
                    role=member.guild.get_role(snowflake(id))
                    if safe_role(role,member.guild,self.config.get('security',{}).get('protected_roles',[])): await member.add_roles(role,reason='LiveryLab Autorolle')
                if d.get('dm'): await member.send(variables(d['dm'],member))
        except Exception as exc:
            log.exception('Mitgliedsnachricht fehlgeschlagen: %s',kind)
            await self.event_log('Bot-Fehler · Mitgliedsnachricht',{'user_id':str(member.id),'channel_id':str(d.get('channel_id','')),'module':kind,'error_type':type(exc).__name__})
    async def event_log(self,name,data):
        d=self.config.get('security',{})
        if not d.get('logging_enabled'): return
        try:
            await self.log_event(name,data,discord_already=name=='Anti-Nuke · Alarm')
        except Exception: log.exception('Event-Protokoll nicht gespeichert')
    async def on_member_join(self,m):
        if m.guild.id!=self.guild_id: return
        self.team_dirty()
        await self.welcome(m,'welcome')
        await self.event_log('Mitglied beigetreten',{'user_id':str(m.id)})
        d=self.config.get('security',{})
        if not d.get('enabled') or not d.get('anti_raid'): return
        now=asyncio.get_running_loop().time();window=max(10,min(300,int(d.get('raid_window',60))))
        self.join_times.append(now)
        while self.join_times and self.join_times[0]<now-window: self.join_times.popleft()
        if len(self.join_times)>=max(3,min(100,int(d.get('raid_threshold',10)))) and now-self.last_raid_alert>=window:
            self.last_raid_alert=now
            detail={'count':len(self.join_times),'window':window}
            try:
                c=await self.security_alert_channel() if self.guild_id==GUILD else await self.private_alert_channel(d['alert_channel_id'])
                await c.send(embed=discord.Embed(title='LiveryLab · Möglicher Raid',description=f'{detail["count"]} Beitritte in {window} Sekunden. Bitte manuell prüfen.',color=0xD7263D),allowed_mentions=discord.AllowedMentions.none())
                await self.log_event('Möglicher Raid',detail,discord_already=True)
            except Exception:
                log.exception('Direkter Raid-Alarm fehlgeschlagen')
                await self.event_log('Möglicher Raid',detail)
    async def on_raw_member_remove(self,payload):
        if payload.guild_id!=self.guild_id:return
        g=self.get_guild(payload.guild_id)
        if g is None:return
        # The bot intentionally disables member caching. Raw removal always fires.
        # A bare User has no guild or joined_at; adapt it for the shared templates.
        from types import SimpleNamespace
        u=payload.user
        m=u if isinstance(u,discord.Member) else SimpleNamespace(
            id=u.id,mention=u.mention,name=u.name,display_name=u.display_name,
            display_avatar=u.display_avatar,created_at=u.created_at,joined_at=None,guild=g)
        self.team_dirty()
        await self.welcome(m,'goodbye')
        await self.event_log('Mitglied verlassen',{'user_id':str(m.id)})
        try:await self.dashboard_apply(set(),check={str(m.id)})
        except Exception:log.exception('Dashboard-Zugang nicht entfernt')
    async def on_member_update(self,before,after):
        if after.guild.id==self.guild_id and {r.id for r in before.roles}!={r.id for r in after.roles}:
            self.team_dirty()
            await self.event_log('Rollen geändert',{'user_id':str(after.id),'added':[str(r.id) for r in after.roles if r not in before.roles],'removed':[str(r.id) for r in before.roles if r not in after.roles]})
    async def on_guild_channel_create(self,c):
        if c.guild.id==self.guild_id and not c.name.startswith('shop-bestellung-'): await self.event_log('Kanal erstellt',{'channel_id':str(c.id),'name':c.name})
    async def on_guild_channel_delete(self,c):
        if c.guild.id==self.guild_id:
            if self.guild_id==GUILD:await self.ticket_channel_deleted(c.id)
            if not c.name.startswith('shop-bestellung-') and not await self.is_shop_log_channel(c.id):await self.event_log('Kanal gelöscht',{'channel_id':str(c.id),'name':c.name})
    async def reaction_role(self,payload,add):
        if payload.guild_id!=self.guild_id or payload.user_id==self.user.id:return
        for d in self.reaction_roles:
            if str(payload.channel_id)!=str(d.get('channel_id')) or str(payload.message_id)!=str(d.get('message_id')) or str(payload.emoji)!=d.get('emoji'): continue
            try:
                g=self.guild();member=payload.member or await g.fetch_member(payload.user_id)
                role=g.get_role(snowflake(d['role_id']))
                if self.guild_id==GUILD and privileged_role(d['role_id'],self.config):continue
                if member.bot or not safe_role(role,g,self.config.get('security',{}).get('protected_roles',[])):continue
                if add:await member.add_roles(role,reason='LiveryLab Reaction Role')
                elif d.get('remove_on_unreact',True):await member.remove_roles(role,reason='LiveryLab Reaction Role')
            except Exception:log.exception('Reaction Role fehlgeschlagen')
    async def on_raw_reaction_add(self,payload):await self.reaction_role(payload,True)
    async def on_raw_reaction_remove(self,payload):await self.reaction_role(payload,False)
    def module_due(self,name,interval,now):
        if now<self._module_due.get(name,0):return False
        self._module_due[name]=now+interval
        return True
    @tasks.loop(seconds=20)
    async def worker(self):
        if not self.is_ready(): return
        try:
            await self.refresh()
            for a in await self.db.rpc('claim_actions'):
                try:
                    role=await self.db.rpc('worker_access',{'p_user':a['actor']})
                    if not allowed(role,a['action']): raise ValueError('Berechtigung widerrufen')
                    if a['action'] in OWNER_ONLY_ACTIONS and role!='owner':raise ValueError('Nur der Owner darf diese Aktion ausführen')
                    if role=='support' and a['action'].startswith('ticket_'):
                        tickets=await self.db.get('tickets',f"id=eq.{int(a['payload']['ticket_id'])}&limit=1")
                        if not tickets:raise ValueError('Ticket fehlt')
                        category=await self.record(tickets[0]['category_id'],'ticket_categories')
                        if str(a['actor']) not in list(map(str,category['data'].get('dashboard_support_ids',[]))):raise ValueError('Kein Zugriff auf diese Ticketkategorie')
                    result=await self.execute(a)
                    await self.db.patch('actions',f"id=eq.{a['id']}",{'status':'done','result':str(result),'finished_at':datetime.now(timezone.utc).isoformat()})
                except Exception as e:
                    log.exception('Aktion fehlgeschlagen')
                    await self.db.patch('actions',f"id=eq.{a['id']}",{'status':'failed','result':str(e)[:500],'finished_at':datetime.now(timezone.utc).isoformat()})
            await self.db.insert('heartbeat',{'id':True,'seen_at':datetime.now(timezone.utc).isoformat(),'data':{'latency_ms':round(self.latency*1000),'guild_id':str(self.guild_id),'ticket_version':'V11.1-liverylab-branding','liverylab_modules':self.modules_status(),'dashboard_role':getattr(self,'_dashboard_status','ausstehend'),'dashboard_role_id':str(getattr(self,'_dashboard_role_id','') or ''),'owner_role_id':str(getattr(self,'_access_role_ids',{}).get('owner') or ''),'logs_setup':self.config.get('settings',{}).get('logs_setup_v1','pending'),'store_system':True,'store_channels':self.config.get('settings',{}).get('store_channels_v1','pending'),'team_setup':self.config.get('settings',{}).get('team_setup_v1','pending'),'team_channel_id':self.config.get('settings',{}).get('team_channel_id'),'giveaway_system':True,'security_panel_ready':getattr(self,'_security_panel_ready',False),'audit_available':self.guild().me.guild_permissions.view_audit_log,'honeypot_enabled':bool(self.config.get('security',{}).get('honeypot')),'role_setup':self.config.get('settings',{}).get('studio_roles_v3','pending'),'role_skipped':self.config.get('settings',{}).get('studio_roles_skipped',[]),'role_hierarchy':self.config.get('settings',{}).get('studio_role_hierarchy',[]),'verify_setup':self.config.get('settings',{}).get('verify_gate_v1','pending'),'panel_layout':'components_v2','layout_synced':len(getattr(self,'_layout_synced',set())),'community_setup':self.config.get('settings',{}).get('studio_community_v4','pending'),'ticket_setup':self.config.get('settings',{}).get('studio_ticket_v8','pending')}},True)
            try:
                with open('/tmp/novalab-heartbeat','w',encoding='utf-8') as heartbeat_file:heartbeat_file.write(datetime.now(timezone.utc).isoformat())
            except OSError:log.exception('Lokaler Healthcheck konnte nicht aktualisiert werden')
            for operation in (self.studio_branding_sync,self.studio_customer_lookup_setup,self.studio_closed_ticket_cleanup,self.studio_ticket_name_sync,self.studio_ticket_v10_sync,self.ticket_channel_cleanup,self.studio_shop_panel_sync,self.studio_community_setup,self.studio_ticket_setup,self.studio_shop_refresh,self.studio_panel_layout_sync,self.studio_verify_setup,self.studio_roles_setup,self.studio_order_finalize,self.studio_shop_summary_worker,self.studio_shop_card_migrate,self.studio_developer_queue_sync,self.shop_auto_close,self.studio_security_setup,self.studio_audit_poll,self.studio_campaign_worker,self.studio_team_setup,self.studio_application_role_retry,self.studio_team_refresh,self.studio_log_setup,self.studio_log_audit_poll,self.studio_log_flush,self.store_channel_setup,self.store_catalog,self.store_log_worker,self.store_reminders,self.studio_cleanup,self.ticket_review_retry,self.ticket_review_publish,self.studio_review_reset_cleanup,self.studio_public_stats,self.update_inventory,self.update_stats,self.review_requests,self.scheduled_messages,self.finish_polls,self.update_activity,self.ticket_reminders,self.tempvoice_cleanup,self.automod_sync,self.dashboard_role_setup,self.store_customer_backfill):
                name=operation.__name__
                # Critical paths run every worker tick; maintenance is deliberately less frequent.
                interval=MODULE_INTERVALS.get(name,60)
                if not self.module_due(name,interval,asyncio.get_running_loop().time()):continue
                try: await operation()
                except Exception as exc:
                    log.exception('Modul %s konnte nicht aktualisiert werden',name)
                    if name not in ('studio_log_flush','studio_log_setup','studio_log_audit_poll'):
                        stamp=asyncio.get_running_loop().time()
                        errors=getattr(self,'_module_error_logs',{})
                        if stamp-errors.get(name,-1e9)>=300:
                            errors[name]=stamp;self._module_error_logs=errors
                            await self.event_log('Bot-Fehler · Modulfehler',{'module':name,'error_type':type(exc).__name__})
        except Exception: log.exception('Synchronisierung fehlgeschlagen; nächster Versuch im regulären Intervall')
    async def update_inventory(self):
        g=self.guild()
        channels=[{'id':str(c.id),'name':c.name,'type':str(c.type),'everyone_can_view':c.permissions_for(g.default_role).view_channel,'category_id':str(c.category_id) if getattr(c,'category_id',None) else None} for c in sorted(g.channels,key=lambda c:(c.position,c.id)) if not is_ticket_channel_name(c.name)]
        roles=[{'id':str(r.id),'name':r.name,'managed':r.managed,'self_assignable':safe_role(r,g,self.config.get('security',{}).get('protected_roles',[]))} for r in reversed(g.roles) if not r.is_default()]
        data={'guild_id':str(g.id),'channels':channels,'roles':roles,'emojis':[{'id':str(e.id),'name':e.name,'animated':e.animated} for e in g.emojis][:250],'permissions':{'view_audit_log':g.me.guild_permissions.view_audit_log,'manage_channels':g.me.guild_permissions.manage_channels,'manage_roles':g.me.guild_permissions.manage_roles}}
        if data==self.last_inventory:return
        await self.db.insert('records',{'id':'ba5e0000-0000-4000-8000-000000000001','kind':'modules','name':'Discord-Inventar','data':data},True)
        self.last_inventory=data
    async def private_alert_channel(self,id):
        c=await self.channel(id)
        if c.permissions_for(c.guild.default_role).view_channel:raise ValueError('Sicherheitsalarm benötigt einen privaten Kanal')
        return c
    async def on_audit_log_entry_create(self,entry):
        if self.guild_id==GUILD:
            try:await self.studio_log_audit(entry)
            except Exception:log.exception('Audit-Log nicht gespeichert')
            await self.studio_audit_event(entry)
            if entry.action.name=='member_role_update' and getattr(entry.target,'id',None):
                try:await self.owner_role_guard(entry);await self.dashboard_member_check(entry.target.id)
                except Exception:log.exception('Dashboard-Rolle nicht abgeglichen')
    async def on_raw_message_delete(self,payload):await self.studio_raw_message_log(payload,'delete')
    async def on_raw_bulk_message_delete(self,payload):await self.studio_raw_message_log(payload,'bulk')
    async def on_raw_message_edit(self,payload):await self.studio_raw_message_log(payload,'edit')
    async def on_guild_role_update(self,before,after):
        if after.guild.id==self.guild_id:self.team_dirty()
    async def execute(self,a):
        p=a['payload'];act=a['action']
        if act in ('publish_panel','test_panel','publish_announcement'):
            r=await self.record(p['record_id'])
            if r['kind'] not in ('panels','templates','announcements','news','welcome','goodbye','polls'): raise ValueError('Kein Nachrichten-Datensatz')
            d=r['data']
            if d.get('retired'):raise ValueError('Panel ist archiviert')
            channel=await self.channel(d['channel_id'])
            if r['kind']=='polls':
                options=d.get('options',[])
                if not 2<=len(options)<=25: raise ValueError('2–25 Antworten erforderlich')
                view=discord.ui.View(timeout=None)
                view.add_item(discord.ui.Select(custom_id=f"nova:vote:{r['id']}",placeholder='Deine Stimme',min_values=1,max_values=len(options) if d.get('multiple') else 1,options=[discord.SelectOption(label=str(v)[:100],value=str(idx)) for idx,v in enumerate(options)]))
                message=discord.Embed(title=r['name'][:256],description='Wähle deine Antwort. Erneutes Abstimmen ersetzt deine Stimme.',color=9133302)
                if act=='test_panel':
                    await channel.send(embed=message);return 'Umfrage-Vorschau ohne Abstimmung'
                if d.get('closed') or due(d.get('ends_at')):raise ValueError('Umfrage bereits beendet')
                if d.get('message_id'):
                    old=await channel.fetch_message(snowflake(d['message_id']))
                    if old.author.id!=self.user.id:raise ValueError('Fremde Nachricht')
                    sent=await old.edit(embed=message,view=view)
                else:sent=await channel.send(embed=message,view=view)
                changed=await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':{**d,'message_id':str(sent.id)}})
                if not changed:raise ValueError(f'Umfrage {sent.id} gesendet, Konfiguration gleichzeitig geändert.')
                return 'Umfrage veröffentlicht'
            if ('@everyone' in json.dumps(d) or '@here' in json.dumps(d)) and not p.get('confirm_mass_mention'): raise ValueError('Massen-Erwähnung muss bestätigt werden')
            member=self.guild().me if act=='test_panel' and r['kind'] in ('welcome','goodbye') else None
            msg=self.message(d,member)
            if act=='test_panel':
                for item in (msg['view'].walk_children() if isinstance(msg['view'],discord.ui.LayoutView) else msg['view'].children):
                    if isinstance(item,(discord.ui.Button,discord.ui.Select)) and getattr(item,'url',None) is None:item.disabled=True
            old_message=None
            if act!='test_panel' and d.get('message_id'):
                try:old_message=await channel.fetch_message(snowflake(d['message_id']))
                except discord.NotFound:
                    log.info('Panel %s fehlt; wird neu veröffentlicht',r['id'])
            if old_message is not None:
                if old_message.author.id!=self.user.id: raise ValueError('Fremde Nachricht')
                sent=await self.edit_panel(old_message,d,member=member)
            else: sent=await channel.send(**msg)
            if act!='test_panel':
                old=d.pop('previous_message',None)
                if isinstance(old,dict) and old.get('message_id') and str(old.get('message_id'))!=str(sent.id):
                    # Panel wurde in einen anderen Kanal verschoben: alte Bot-Nachricht entfernen, nie fremde.
                    try:
                        oc=await self.channel(old['channel_id']);om=await oc.fetch_message(snowflake(old['message_id']))
                        if om.author.id==self.user.id:await om.delete()
                    except (discord.NotFound,ValueError):pass
                    except discord.HTTPException:log.exception('Alte Panel-Nachricht konnte nicht entfernt werden')
                d['message_id']=str(sent.id)
                changed=await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':d})
                if not changed:raise ValueError(f'Nachricht {sent.id} gesendet, Konfiguration gleichzeitig geändert. Nachricht manuell verknüpfen.')
            return f'Nachricht {sent.id}'
        if act=='ticket_manage':return await self.manage_ticket(int(p['ticket_id']),p,str(a['actor']))
        if act.startswith('ticket_'):
            member=await self.guild().fetch_member(snowflake(a['actor']))
            return await self.ticket_action(int(p['ticket_id']),act.removeprefix('ticket_'),member,p.get('reason','Dashboard'))
        if act=='application_review':return await self.review_application(p,a['actor'])
        if act=='setup_reaction_role':
            r=await self.record(p['record_id'],'roles');d=r['data'];g=self.guild()
            if d.get('type')!='reaction' or not d.get('enabled',True):raise ValueError('Keine aktive Reaction Role')
            if not safe_role(g.get_role(snowflake(d['role_id'])),g,self.config.get('security',{}).get('protected_roles',[])):raise ValueError('Rolle nicht sicher zuweisbar')
            c=await self.channel(d['channel_id']);m=await c.fetch_message(snowflake(d['message_id']));await m.add_reaction(d['emoji'])
            return 'Reaktion eingerichtet'
        if act=='poll_close':
            r=await self.record(p['record_id'],'polls')
            await self.close_poll(r);return 'Umfrage beendet'
        if act=='backup':
            records=await self.fetch_all('records','kind=in.(welcome,goodbye,ticket_categories,panels,forms,announcements,news,polls,statistics,roles,security,settings,templates,website_draft)&order=id')
            await self.db.insert('records',{'kind':'backups','name':datetime.now(timezone.utc).isoformat(),'data':{'records':records}});return 'Konfigurationsbackup gespeichert'
        if act=='restore':
            r=await self.record(p['record_id'],'backups')
            safe_kinds={'welcome','goodbye','ticket_categories','panels','forms','announcements','news','polls','statistics','roles','security','settings','templates','website_draft'}
            for row in r['data']['records']:
                if row.get('kind') not in safe_kinds:continue
                payload={k:row[k] for k in ('id','kind','name','data')}
                if row['kind'] in ('announcements','news'):payload['data']={**payload['data'],'schedule_state':'draft'}
                await self.db.insert('records',payload,True)
            return 'Konfiguration wiederhergestellt'
        if act=='moderate':
            if p.get('type')=='unban':
                await self.guild().unban(discord.Object(id=snowflake(p['user_id'])),reason=str(p.get('reason','LiveryLab Moderation'))[:512])
                await self.event_log('Entbannung',{'user_id':str(p['user_id']),'actor':str(a['actor']),'reason':str(p.get('reason',''))[:512]});return 'Entbannt'
            m=await self.guild().fetch_member(snowflake(p['user_id']))
            protected=set(map(str,self.config.get('security',{}).get('protected_roles',[])))
            if m.id in (self.owner_id,self.guild().owner_id) or self.access_level_for(m)=='owner' or m.top_role>=self.guild().me.top_role or any(str(r.id) in protected for r in m.roles): raise ValueError('Geschütztes Mitglied')
            reason=p.get('reason','LiveryLab Moderation')[:512]
            if p['type']=='timeout':
                from datetime import timedelta
                await m.timeout(timedelta(minutes=min(40320,max(1,int(p.get('minutes',10))))),reason=reason)
            elif p['type']=='kick': await m.kick(reason=reason)
            elif p['type']=='ban': await m.ban(reason=reason,delete_message_seconds=0)
            elif p['type']=='warn':
                try:await m.send('Verwarnung auf '+self.guild().name+': '+reason)
                except discord.HTTPException:pass
            else: raise ValueError('Unbekannte Moderationsaktion')
            try:await self.mod_case(m.id,self.owner_id,p['type'],'Dashboard: '+reason,int(p.get('minutes',10)) if p['type']=='timeout' else None)
            except Exception:log.exception('Moderationsfall nicht gespeichert')
            await self.event_log('Moderation',{'user_id':str(m.id),'type':p['type'],'actor':str(a['actor']),'reason':reason});return 'Ausgeführt'
        if act=='sync_commands': await self.tree.sync(guild=discord.Object(self.guild_id));return 'Befehle synchronisiert'
        if act=='order_delete':return await self.store_order_delete(p,a['actor'])
        if act=='dashboard_role_sync':await self.dashboard_role_setup();return 'Dashboard-Rolle synchronisiert: '+getattr(self,'_dashboard_status','')
        result=await self.modules_execute(act,p,a['actor'])
        if result is not None:return result
        raise ValueError('Nicht unterstützte Aktion')
    async def fetch_all(self,table,query='',maximum=10000):
        output=[]
        for offset in range(0,maximum,500):
            batch=await self.db.get(table,query+('&' if query else '')+f'limit=500&offset={offset}')
            output.extend(batch)
            if len(batch)<500:return output
        raise RuntimeError(f'{table}: Statistiklimit erreicht; keine unvollständigen Zahlen veröffentlichen')
    async def update_activity(self):
        value=str(self.config.get('settings',{}).get('activity','LiveryLab Business'))[:128]
        if self.active_activity!=value:
            await self.change_presence(activity=discord.Game(value) if value else None)
            self.active_activity=value
    async def update_stats(self):
        d=self.config.get('statistics',{})
        if not d.get('enabled'): return
        now=asyncio.get_running_loop().time()
        due_all=now-getattr(self,'last_stats',-1e9)>=max(300,int(d.get('interval',600)))
        rating_dirty=getattr(self,'_rating_stats_dirty',False)
        if not due_all and not rating_dirty:return
        # Coalesce frequent reviews to respect Discord channel-name rate limits.
        if not due_all and now-getattr(self,'_last_rating_update',-1e9)<300:return
        if due_all:self.last_stats=now
        metrics={spec['metric'] for spec in d.get('channels',[])}
        if not due_all:metrics&={'reviews','rating'}
        values={}
        if metrics & {'members','online'}:
            try:
                g=await self.fetch_guild(self.guild_id,with_counts=True)
                values['members']=g.approximate_member_count if g.approximate_member_count is not None else self.guild().member_count
                values['online']=g.approximate_presence_count
            except Exception:
                log.exception('Discord-Statistik nicht verfügbar')
                values['members']=self.guild().member_count
        if metrics & {'reviews','rating'}:
            try:
                reviews=await self.fetch_all('public_reviews','select=id,stars&order=id')
                values['reviews']=len(reviews)
                values['rating']=f"{sum(r['stars'] for r in reviews)/len(reviews):.1f}/5" if reviews else '0'
            except Exception:log.exception('Bewertungsstatistik nicht verfügbar')
        if metrics & {'open_tickets','closed_tickets'}:
            tickets=await self.fetch_all('tickets','select=id,status&order=id')
            values.update(open_tickets=sum(t['status'] in ('open','claimed') for t in tickets),closed_tickets=sum(t['status'] in ('closed','archived') for t in tickets))
        if metrics & {'customers','completed_orders'}:
            rows=await self.fetch_all('records','kind=in.(customers,orders)&select=id,kind,data&order=id')
            values.update(customers=sum(r['kind']=='customers' for r in rows),completed_orders=sum(r['kind']=='orders' and r['data'].get('status')=='Abgeschlossen' for r in rows))
        if 'open_applications' in metrics:
            rows=await self.fetch_all('application_sessions','select=id,status&order=id')
            values['open_applications']=sum(a['status'] in ('submitted','question','interview') for a in rows)
        rating_ok=True;rating_seen=False
        for spec in d.get('channels',[]):
            metric=spec['metric']
            if metric not in metrics:continue
            is_rating=metric in ('reviews','rating')
            if is_rating:rating_seen=True
            if values.get(metric) is None:
                if is_rating:rating_ok=False
                continue
            name=str(spec['name']).replace('{value}',str(values[metric]))[:100]
            try:
                c=await self.channel(spec['channel_id'])
                if not isinstance(c,(discord.VoiceChannel,discord.StageChannel)):
                    if is_rating:rating_ok=False
                    continue
                if c.name!=name:
                    await c.edit(name=name,reason='LiveryLab Statistik')
                    await asyncio.sleep(2)
                if is_rating:self._last_rating_update=now
            except Exception:
                if is_rating:rating_ok=False
                log.exception('Statistikkanal %s konnte nicht aktualisiert werden',spec['channel_id'])
        if rating_seen:
            self._rating_stats_dirty=not rating_ok
            self._last_rating_update=now
    async def scheduled_messages(self):
        rows=await self.db.get('records','kind=in.(announcements,news)&data->>schedule_state=eq.scheduled&order=updated_at&limit=100')
        for r in rows:
            d=r['data']
            if not due(d.get('scheduled_at')):continue
            next_at=next_schedule(d['scheduled_at'],d.get('repeat_minutes',0))
            claimed=await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':{**d,'schedule_state':'running'}})
            if not claimed:continue
            try:
                channel=await self.channel(d['channel_id'])
                # Scheduled messages never send mass mentions.
                sent=await channel.send(**self.message(d))
                result={**d,'message_id':str(sent.id),'schedule_state':'scheduled' if next_at else 'sent','scheduled_at':next_at,'last_sent_at':datetime.now(timezone.utc).isoformat()}
                await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{claimed[0]['version']}",{'data':result})
            except Exception:
                log.exception('Geplante Nachricht fehlgeschlagen')
                await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{claimed[0]['version']}",{'data':{**d,'schedule_state':'failed'}})
    async def poll_result(self,r):
        votes=await self.fetch_all('votes',f"poll_id=eq.{r['id']}&select=user_id,choices&order=user_id")
        options=r['data'].get('options',[])
        counts=[sum(idx in v['choices'] for v in votes) for idx in range(len(options))]
        return ('\n'.join(f"{str(option)[:100]}: {counts[idx]} ({round(100*counts[idx]/max(1,len(votes)))}%)" for idx,option in enumerate(options))+'\n\n'+str(len(votes))+' Teilnehmer')[:4000]
    async def close_poll(self,r):
        async with self.locks.setdefault(f"poll:{r['id']}",asyncio.Lock()):
            r=await self.record(r['id'],'polls')
            if r['data'].get('closed'):return
            await self._close_poll(r)
    async def _close_poll(self,r):
        d=r['data']
        changed=await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':{**d,'closed':True,'result_pending':True}})
        if not changed:raise ValueError('Umfrage wurde gleichzeitig geändert')
        await self.publish_poll_result(changed[0])
    async def publish_poll_result(self,r):
        d=r['data']
        if d.get('message_id'):
            c=await self.channel(d['channel_id']);m=await c.fetch_message(snowflake(d['message_id']))
            if m.author.id!=self.user.id:raise ValueError('Fremde Nachricht')
            await m.edit(embed=discord.Embed(title=r['name'][:256],description='Abgeschlossen\n'+await self.poll_result(r),color=9133302),view=None)
        await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':{**d,'result_pending':False}})
    async def finish_polls(self):
        for r in await self.db.get('records','kind=eq.polls&limit=1000'):
            try:
                if r['data'].get('closed') and r['data'].get('result_pending'):
                    async with self.locks.setdefault(f"poll:{r['id']}",asyncio.Lock()):
                        current=await self.record(r['id'],'polls')
                        if current['data'].get('result_pending'):await self.publish_poll_result(current)
                elif not r['data'].get('closed') and due(r['data'].get('ends_at')):await self.close_poll(r)
            except Exception:log.exception('Umfrageabschluss fehlgeschlagen')
    async def ticket_reminders(self):
        now=asyncio.get_running_loop().time()
        if now-self.last_ticket_reminders<900:return
        self.last_ticket_reminders=now
        categories=await self.db.get('records','kind=eq.ticket_categories&limit=1000')
        for category in categories:
            d=category['data'];hours=int(d.get('reminder_hours') or 0)
            if not 1<=hours<=720:continue
            cutoff=datetime.now(timezone.utc)-timedelta(hours=hours)
            tickets=await self.db.get('tickets',f"category_id=eq.{category['id']}&status=in.(open,claimed)&created_at=lt.{quote(cutoff.isoformat())}&limit=100")
            for t in tickets:
                try:
                    async with self.locks.setdefault(f"ticket-action:{t['id']}",asyncio.Lock()):
                        rows=await self.db.get('tickets',f"id=eq.{t['id']}&status=in.(open,claimed)&limit=1")
                        if not rows:continue
                        t=rows[0];meta=dict(t.get('metadata') or {})
                        if meta.get('reminder_sent_at'):continue
                        c=await self.channel(t['channel_id']);last=None
                        async for message in c.history(limit=1):last=message.created_at
                        if last and last>cutoff:continue
                        # Claim reminder first: one notification per ticket lifecycle, no spam on crashes.
                        meta['reminder_sent_at']=datetime.now(timezone.utc).isoformat()
                        changed=await self.db.patch('tickets',f"id=eq.{t['id']}&status=eq.{t['status']}",{'metadata':meta})
                        if changed:await c.send('Dieses Ticket ist seit einiger Zeit inaktiv. Falls du noch Hilfe benötigst, antworte bitte hier. Das Ticket wird nicht automatisch geschlossen.')
                except Exception:log.exception('Ticket-Erinnerung fehlgeschlagen')
    async def open_ticket(self,i,id,answers=None,package=None,giveaway_id=None):
        if self.guild_id==GUILD and package:
            async with self.locks.setdefault('store:admission',asyncio.Lock()):
                package=await self.store_admit(id,package,giveaway_id)
                ticket=await self._open_ticket(i,id,answers,package,giveaway_id)
                if ticket:await self.order_notify(ticket,'Deine Bestellung wurde erstellt. Preis und Leistungsumfang werden zuerst vereinbart.')
                return ticket
        return await self._open_ticket(i,id,answers,package,giveaway_id)
    async def _open_ticket(self,i,id,answers=None,package=None,giveaway_id=None):
        if self.guild_id==GUILD:
            if id in (*PRODUCT_CATEGORIES,CUSTOM_CATEGORY) and not package:raise ValueError('Bestellungen sind nur über das Preis- & Leistungs-Panel möglich')
            if package:order_product(id,package)
        try:r=await self.record(id,'ticket_categories')
        except ValueError:
            log.error('Ticketkategorie %s fehlt in der konfigurierten Datenbank',id)
            raise ValueError('Ticketkategorie fehlt. Bitte das aktuelle Panel verwenden.') from None
        d=r['data']
        if d.get('enabled',True) is False: raise ValueError('Ticketkategorie ist deaktiviert: '+r['name'])
        support_orders=None
        if self.guild_id==GUILD and str(r['id'])==record_id(71):
            fields=dict(answers or [])
            support_orders,problem=await self.validate_customer_support(i,fields.get('Kundennummer',''),fields.get('Anliegen',''))
            from studio_store import order_number,info
            from studio_store_center import customer_label
            customer_number=customer_label(info(support_orders[0]),support_orders[0]['user_id'])
            answers=[('Kundennummer',customer_number),('Anliegen',problem)]
        else:
            await self.check_ticket_customer(i,d)
        lock=self.locks.setdefault(f'ticket:{i.user.id}',asyncio.Lock())
        async with lock:
            # Serialize creation per user, without restricting their number of tickets.
            parent=await self.channel(d['category_id'])
            if not parent.permissions_for(i.guild.me).manage_channels:raise ValueError('Bot benötigt Kanalverwaltung in der Ticket-Kategorie')
            if not isinstance(parent,discord.CategoryChannel): raise ValueError('Keine Discord-Kategorie')
            overwrites={i.guild.default_role:discord.PermissionOverwrite(view_channel=False),i.user:discord.PermissionOverwrite(view_channel=True,send_messages=True,read_message_history=True),i.guild.me:discord.PermissionOverwrite(view_channel=True,send_messages=True,manage_channels=True,read_message_history=True,mention_everyone=True)}
            live_roles={str(role.id):role for role in await i.guild.fetch_roles()}
            if not d.get('support_roles'):raise ValueError('Keine Supportrollen konfiguriert')
            for rid in d.get('support_roles',[]):
                role=live_roles.get(str(rid))
                if not role or role.is_default():raise ValueError('Supportrolle fehlt oder ist @everyone – private Ticketanlage abgebrochen')
                overwrites[role]=discord.PermissionOverwrite(view_channel=True,send_messages=True,read_message_history=True)
            if package:
                for role in await self.shop_developer_roles():overwrites[role]=discord.PermissionOverwrite(view_channel=True,send_messages=True,read_message_history=True)
            try:row=await self.db.rpc('reserve_ticket',{'p_user':str(i.user.id),'p_category':str(r['id'])})
            except Exception:
                log.exception('Ticketreservierung fehlgeschlagen: Kategorie %s',r['id'])
                raise
            if isinstance(row,list):row=row[0]
            channel=None
            try:
                meta=dict(row.get('metadata') or {})
                week,number=await self.reserve_shop_number() if package else (None,None)
                customer_number=await self.store_customer_number(i.user.id) if package else None
                channel_name=shop_channel_name(number) if package else f"ticket-{row['id']}"
                if self.guild_id==GUILD:
                    prefix,channel_number=await self.reserve_ticket_channel_number(r['id'])
                    channel_name=typed_ticket_name(prefix,channel_number)
                    meta['ticket_channel_naming']={'prefix':prefix,'number':channel_number}
                channel=await i.guild.create_text_channel(channel_name,category=parent,overwrites=overwrites,reason='LiveryLab Shop' if package else 'LiveryLab Support',topic=f'LiveryLab Shop · {week} · NOVA-{row["id"]:04d}' if package else None)
                if package:meta['shop_order']={'source':'price_panel','product':order_product(id,package),'package':package['label'],'package_key':package['key'],'price':package['price'],'shop_week':week,'shop_number':number,'customer_username':i.user.name,'customer_number':customer_number}
                if giveaway_id:
                    if not package or package['price']!='0 €':raise ValueError('Gewinn muss kostenlos sein')
                    meta['shop_order']['giveaway_id']=str(giveaway_id)
                if support_orders is not None:
                    meta['customer_support_number']=customer_number
                    meta['customer_support_order_ids']=[int(t['id']) for t in support_orders]
                    if len(support_orders)==1:meta['customer_support_order_id']=int(support_orders[0]['id'])
                meta['ticket_answers']=[(str(label),str(answer)) for label,answer in (answers or []) if label not in ('Gewählte Leistung','Preis')]
                updated=await self.db.patch('tickets',f"id=eq.{row['id']}&status=eq.opening",{'channel_id':str(channel.id),'status':'open','metadata':meta})
                if not updated:raise RuntimeError('Ticketreservierung wurde geändert')
            except Exception:
                if channel:
                    try:await channel.delete(reason='LiveryLab Einrichtung fehlgeschlagen')
                    except Exception:log.exception('Neu erstellter Ticketkanal muss manuell geprüft werden')
                await self.db.patch('tickets',f"id=eq.{row['id']}&status=eq.opening",{'status':'archived','close_reason':'Erstellung fehlgeschlagen'})
                raise
            ticket={**row,'status':'open','channel_id':str(channel.id),'metadata':meta}
            await self.event_log('Ticket eröffnet',{'ticket_id':row['id'],'user_id':str(i.user.id),'channel_id':str(channel.id)})
            if support_orders is not None:
                await self.event_log('Ticket Kunden-Support eröffnet',{'ticket_id':row['id'],'user_id':str(i.user.id),'channel_id':str(channel.id)})
            if package:await self.event_log('Bestellung eröffnet',{'ticket_id':row['id'],'user_id':str(i.user.id),'package':package['label'],'giveaway':bool(giveaway_id)})
            v=ticket_controls(row['id'],ticket)
            try:
                ping=i.guild.get_role(int(d['ticket_ping_role'])) if d.get('ticket_ping_role') else None
                if package:
                    from studio_roles import DEV_TEAM
                    ping=i.guild.get_role(DEV_TEAM)
                    await channel.send(view=order_layout(ticket,ping.mention if ping and ping in overwrites else None),allowed_mentions=discord.AllowedMentions(roles=[ping] if ping and ping in overwrites else [],users=False,everyone=False))
                else:await channel.send(content=ping.mention if ping and not ping.is_default() and str(ping.id) in list(map(str,d.get('support_roles',[]))) else None,allowed_mentions=discord.AllowedMentions(roles=[ping] if ping and not ping.is_default() else [],users=False,everyone=False),embed=ticket_embed(ticket,r),view=v)
                for label,answer in (answers or []):
                    if len(str(answer))>800:await channel.send((str(label)+'\n'+str(answer))[:2000],allowed_mentions=discord.AllowedMentions.none())
            except Exception:
                log.exception('Ticket erstellt, Begrüßung unvollständig')
                await i.followup.send(f'Ticket erstellt: {channel.mention}. Die Begrüßung konnte nicht vollständig gesendet werden.',ephemeral=True);return ticket
            await i.followup.send('Ticket erstellt: '+channel.mention,ephemeral=True)
            return ticket
    async def check_ticket_customer(self,i,d):
        required=d.get('required_role_id')
        if not required:return
        if not i.guild or i.guild.id!=self.guild_id or i.user.bot:raise ValueError('Falscher Server')
        member=await i.guild.fetch_member(i.user.id)
        if member.id in (self.owner_id,i.guild.owner_id) or any(str(role.id)==str(required) for role in member.roles):return
        if self.guild_id==GUILD and str(required)=='1576442814911225967' and await self.store_orders(uid=member.id):return
        raise ValueError('Kunden-Support ist für Kunden mit einer Bestellung. Bitte nutze den allgemeinen Support.')
    async def ticket_form(self,i,id,package=None):
        if self.guild_id==GUILD and str(id)==record_id(71):
            await self.customer_support_form(i);return
        if self.guild_id==GUILD and bool(id in (*PRODUCT_CATEGORIES,CUSTOM_CATEGORY))!=bool(package):raise ValueError('Bestellungen sind nur über das Preis- & Leistungs-Panel möglich')
        r=await self.record(id,'ticket_categories');questions=r['data'].get('questions',[])
        if not r['data'].get('enabled',True):raise ValueError('Ticketkategorie ist noch nicht freigeschaltet')
        await self.check_ticket_customer(i,r['data'])
        prefix=[('Gewählte Leistung',package['label']),('Preis',package['price'])] if package else []
        if package:questions=[]  # Shop tickets must never open a text modal.
        if not questions:
            await i.response.defer(ephemeral=True);await self.open_ticket(i,id,prefix,package);return
        if not 1<=len(questions)<=5:raise ValueError('Ticketformular benötigt maximal fünf Fragen')
        lang='de'
        modal=discord.ui.Modal(title=tr(package['label'] if package else r['name'],lang)[:45])
        for q in questions:
            label=tr(str(q.get('label','') if isinstance(q,dict) else q),lang)[:45]
            modal.add_item(discord.ui.TextInput(label=label,style=discord.TextStyle.paragraph,max_length=1500,required=q.get('required',True) if isinstance(q,dict) else True))
        async def submit(interaction):
            await interaction.response.defer(ephemeral=True)
            try:await self.open_ticket(interaction,id,prefix+[(q.label,q.value) for q in modal.children],package)
            except Exception as e:await interaction.followup.send(str(e)[:500],ephemeral=True)
        modal.on_submit=submit
        await i.response.send_modal(modal)
    async def manage_ticket(self,id,p,actor):
        async with self.locks.setdefault(f'ticket-action:{id}',asyncio.Lock()):
            rows=await self.db.get('tickets',f'id=eq.{id}&limit=1')
            if not rows:raise ValueError('Ticket fehlt')
            t=rows[0];meta=dict(t.get('metadata') or {});op=p['operation'];val=str(p.get('value','')).strip()
            patch={};c=await self.channel(t['channel_id'])
            if op=='priority':
                if val not in ('low','normal','high','urgent'):raise ValueError('Ungültige Priorität')
                patch['priority']=val
            elif op=='note':
                if not 1<=len(val)<=1000:raise ValueError('Notiz benötigt 1–1000 Zeichen')
                notes=list(meta.get('notes',[]))
                if len(notes)>=100:raise ValueError('Maximal 100 Notizen pro Ticket')
                notes.append({'text':val,'actor':actor,'created_at':datetime.now(timezone.utc).isoformat()});meta['notes']=notes;patch['metadata']=meta
            elif op=='rename':
                import re
                if not re.fullmatch(r'[a-z0-9][a-z0-9-]{1,89}',val):raise ValueError('Kanalname: 2–90 Kleinbuchstaben, Zahlen oder Bindestriche')
                await c.edit(name=val,reason='LiveryLab Ticketverwaltung')
            elif op=='forward':
                if t['status']!='open':raise ValueError('Geclaimte Tickets zuerst durch den aktuellen Bearbeiter freigeben oder bestätigt übergeben')
                target=await self.record(val,'ticket_categories');cfg=target['data']
                if not cfg.get('enabled',True):raise ValueError('Zielkategorie deaktiviert')
                parent=await self.channel(cfg['category_id']);g=self.guild()
                if not isinstance(parent,discord.CategoryChannel):raise ValueError('Ziel ist keine Kategorie')
                overwrites={g.default_role:discord.PermissionOverwrite(view_channel=False),g.me:discord.PermissionOverwrite(view_channel=True,send_messages=True,manage_channels=True,read_message_history=True)}
                for uid in set([t['user_id'],*meta.get('participants',[])]):
                    try:m=await g.fetch_member(snowflake(uid))
                    except discord.NotFound:continue
                    overwrites[m]=discord.PermissionOverwrite(view_channel=True,send_messages=True,read_message_history=True)
                for rid in cfg.get('support_roles',[]):
                    role=g.get_role(snowflake(rid))
                    if not role or role.is_default():raise ValueError('Ungültige Supportrolle; Weiterleitung abgebrochen')
                    overwrites[role]=discord.PermissionOverwrite(view_channel=True,send_messages=True,read_message_history=True)
                # Replace the ACL, do not synchronize with potentially public category permissions.
                old_overwrites=c.overwrites;old_parent=c.category
                await c.edit(category=parent,overwrites=overwrites,sync_permissions=False,reason='LiveryLab private Weiterleitung')
                try:
                    changed=await self.db.patch('tickets',f"id=eq.{id}&status=eq.{t['status']}&category_id=eq.{t['category_id']}",{'category_id':val,'status':'open','assigned_to':None,'claimed_at':None})
                    if not changed:raise RuntimeError('Ticket gleichzeitig geändert')
                except Exception:
                    try:await c.edit(category=old_parent,overwrites=old_overwrites,sync_permissions=False,reason='LiveryLab Weiterleitung zurückgesetzt')
                    except Exception:log.exception('ACL-Kompensation fehlgeschlagen; manuell prüfen')
                    raise
                return 'Ticket privat weitergeleitet'
            elif op=='assign':
                if t['status']!='open':raise ValueError('Geclaimte Tickets nur per bestätigter Übergabe im Discord-Ticket weitergeben')
                g=self.guild();m=await g.fetch_member(snowflake(val));cat=await self.record(t['category_id'],'ticket_categories')
                if m.bot or not (await self.team(m) or set(map(str,cat['data'].get('support_roles',[]))).intersection(str(r.id) for r in m.roles)):raise ValueError('Benutzer ist nicht für diese Kategorie zuständig')
                patch={'assigned_to':str(m.id),'status':'claimed','claimed_at':t.get('claimed_at') or datetime.now(timezone.utc).isoformat()}
            elif op in ('add_user','remove_user'):
                if t['status'] not in ('open','claimed'):raise ValueError('Teilnehmer nur in offenen Tickets verwalten')
                g=self.guild();m=await g.fetch_member(snowflake(val));ids=list(map(str,meta.get('participants',[])))
                if m.bot or str(m.id)==t['user_id']:raise ValueError('Bot oder ursprünglicher Kunde kann hier nicht geändert werden')
                if op=='add_user':
                    if str(m.id) in ids:return 'Teilnehmer bereits hinzugefügt'
                    if not c.overwrites_for(m).is_empty():raise ValueError('Benutzer besitzt bereits eigene Kanalrechte; manuell prüfen')
                    if len(ids)>=20:raise ValueError('Maximal 20 zusätzliche Teilnehmer')
                    await c.set_permissions(m,view_channel=True,send_messages=True,read_message_history=True,reason='LiveryLab Ticketteilnehmer')
                    ids.append(str(m.id))
                else:
                    if str(m.id) not in ids:raise ValueError('Teilnehmer wurde nicht durch LiveryLab hinzugefügt')
                    await c.set_permissions(m,overwrite=None,reason='LiveryLab Ticketteilnehmer entfernt')
                    ids.remove(str(m.id))
                meta['participants']=ids;patch['metadata']=meta
            else:raise ValueError('Unbekannte Ticketverwaltung')
            if patch:
                changed=await self.db.patch('tickets',f"id=eq.{id}&status=eq.{t['status']}",patch)
                if not changed:raise ValueError('Ticket wurde gleichzeitig geändert; Rechte prüfen')
            await self.event_log(f'Ticket {id}: {op}',{'ticket_id':id,'actor':actor})
            return 'Ticketverwaltung gespeichert'
    async def ticket_participants(self,c,t,view,send):
        ids=[t['user_id'],*t.get('metadata',{}).get('participants',[])]
        for uid in set(ids):
            try:m=await self.guild().fetch_member(snowflake(uid))
            except discord.NotFound:continue
            perms=c.overwrites_for(m);perms.view_channel=view;perms.send_messages=send
            await c.set_permissions(m,overwrite=perms)
    async def ticket_action(self,id,action,member,reason='Discord'):
        async with self.locks.setdefault(f'ticket-action:{id}',asyncio.Lock()):
            return await self._ticket_action(id,action,member,reason)
    async def _ticket_action(self,id,action,member,reason='Discord'):
        rows=await self.db.get('tickets',f'id=eq.{id}&limit=1')
        if not rows: raise ValueError('Ticket fehlt')
        t=rows[0];c=await self.channel(t['channel_id'])
        if is_shop_ticket(t) and action in ('claim','release'):raise ValueError('Bestellungen werden über Entwicklerzuweisung verwaltet')
        if member and not await self.team(member):
            cat=await self.record(t['category_id'],'ticket_categories')
            is_support=bool(set(map(str,cat['data'].get('support_roles',[]))).intersection(str(r.id) for r in member.roles))
            if not is_support and not (str(member.id)==t['user_id'] and action=='close'): raise ValueError('Keine Berechtigung')
        if not ticket_transition(t['status'],action):return 'Ticket ist bereits im gewünschten Status'
        if action=='release' and member and str(member.id)!=t.get('assigned_to') and not await self.ticket_admin(member):raise ValueError('Nur der aktuelle Bearbeiter oder die Administration kann freigeben')
        if action=='archive' and member and not await self.ticket_admin(member):raise ValueError('Archivierung nur durch Leitung')
        if action=='archive' and review_window_open(t):raise ValueError('Der Kunde hat nach Abschluss 24 Stunden Zeit für eine Bewertung')
        cat=await self.record(t['category_id'],'ticket_categories')
        dest=cat['data'].get({'claim':'claimed_category_id','release':'category_id','reopen':'category_id','archive':'archive_category_id'}.get(action,''))
        parent=None
        if dest:
            parent=await self.channel(dest)
            if not isinstance(parent,discord.CategoryChannel):raise ValueError('Ticket-Ziel ist keine Kategorie')
        patch={}
        if action=='claim': patch={'status':'claimed','assigned_to':str(member.id) if member else 'dashboard','claimed_at':datetime.now(timezone.utc).isoformat()}
        elif action=='release': patch={'status':'open','assigned_to':None,'claimed_at':None}
        elif action=='close':
            parts=['<!doctype html><meta charset="utf-8"><title>LiveryLab Transkript</title><p>Maximal 5.000 Nachrichten, Dateianhänge nur als Namen.</p>'];size=0;count=0
            async for m in c.history(limit=5000,oldest_first=True):
                item=f'<p><b>{html.escape(str(m.author))}</b> {html.escape(m.created_at.isoformat())}<br>{html.escape(m.content)}'
                for embed in m.embeds:
                    item+='<br>'+html.escape(str(embed.title or ''))+'<br>'+html.escape(str(embed.description or ''))
                    for field in embed.fields:item+='<br><b>'+html.escape(str(field.name))+'</b>: '+html.escape(str(field.value))
                if m.attachments:item+='<br>Anhänge: '+html.escape(', '.join(a.filename for a in m.attachments))
                item+='</p>';size+=len(item.encode('utf-8'))
                if size>9_000_000:parts.append('<p>Transkript wegen Größenlimit gekürzt.</p>');break
                parts.append(item);count+=1
            if count==5000:parts.append('<p>Nachrichtenlimit erreicht; weitere Nachrichten können fehlen.</p>')
            answers=(t.get('metadata') or {}).get('ticket_answers',[])
            if answers:parts.insert(1,'<h2>Ticketformular</h2>'+''.join(f'<p><b>{html.escape(str(label))}</b><br>{html.escape(str(answer))}</p>' for label,answer in answers))
            body=''.join(parts)
            path=f'transcripts/{id}-{int(datetime.now().timestamp())}.html'
            async with self.db.session.post(f'{self.db.url}/storage/v1/object/private/{path}',data=body.encode(),headers={'Content-Type':'text/html'}) as res:
                if res.status>=400: raise RuntimeError('Transkript konnte nicht sicher gespeichert werden')
            await self.db.insert('transcripts',{'ticket_id':id,'path':path})
            await self.ticket_participants(c,t,True,False)
            patch={'status':'closed','close_reason':reason,'closed_at':datetime.now(timezone.utc).isoformat()}
        elif action=='reopen':
            await self.ticket_participants(c,t,True,True)
            meta=dict(t.get('metadata') or {});meta.pop('reminder_sent_at',None)
            patch={'status':'open','closed_at':None,'assigned_to':None,'claimed_at':None,'close_reason':None,'metadata':meta}
        elif action=='archive':
            await self.ticket_participants(c,t,False,False)
            patch={'status':'archived'}
        else: raise ValueError('Unbekannte Ticketaktion')
        if action in ('claim','release','close','reopen','archive'):
            meta=dict(patch.get('metadata',t.get('metadata') or {}));meta.pop('handoff',None);patch['metadata']=meta
        if parent and c.category_id!=parent.id:await c.edit(category=parent,sync_permissions=False,reason='LiveryLab Ticketrouting')
        changed=await self.db.patch('tickets',f"id=eq.{id}&status=eq.{t['status']}",patch)
        if not changed:raise ValueError('Ticketstatus wurde gleichzeitig geändert; Discord-Rechte bitte prüfen')
        await self.event_log(f'Ticket {id}: {action}',{'ticket_id':id,'reason':reason,'actor_id':str(member.id) if member else None,'status':patch.get('status')})
        if action in ('claim','release'):
            try:await c.send('🙋 Übernommen von '+member.mention if action=='claim' and member else '🔄 Ticketstatus aktualisiert.',allowed_mentions=discord.AllowedMentions.none())
            except discord.HTTPException:log.exception('Ticketstatus-Nachricht fehlgeschlagen')
        if action!='archive':
            try:await self.refresh_ticket_card(c,{**t,**patch},cat)
            except Exception:log.exception('Ticketkarte konnte nicht aktualisiert werden')
        return {'claim':'✅ Ticket übernommen.','release':'↩️ Ticket freigegeben.','close':'🔒 Ticket geschlossen. Transkript gespeichert.','reopen':'🔓 Ticket wieder geöffnet.','archive':'📁 Ticket archiviert.'}[action]
    async def review_requests(self):
        if self.guild_id==GUILD or self.config.get('settings',{}).get('ticket_reviews_only'):return
        rows=await self.db.get('records',"kind=eq.orders&data->>status=eq.Abgeschlossen&limit=1000")
        for r in rows:
            d=r['data']
            if not d.get('request_review',False) or d.get('review_request_sent') or not d.get('customer_id'): continue
            if d.get('review_retry_at') and not due(d['review_retry_at']):continue
            try:
                c=await self.record(d['customer_id'],'customers')
                user=await self.fetch_user(snowflake(c['data']['discord_id']))
                view=discord.ui.View(timeout=None)
                view.add_item(discord.ui.Button(label='Auftrag bewerten',custom_id=f"nova:review:{r['id']}"))
                await user.send(f"Möchtest du deinen abgeschlossenen Auftrag {d.get('order_number',r['name'])} bewerten? Die Teilnahme ist freiwillig.",view=view)
            except Exception:
                log.exception('Bewertungsanfrage fehlgeschlagen')
                from datetime import timedelta
                d['review_attempts']=int(d.get('review_attempts',0))+1
                d['review_retry_at']=(datetime.now(timezone.utc)+timedelta(hours=24)).isoformat()
                if d['review_attempts']>=3:d['request_review']=False
            else:d['review_request_sent']=True
            await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':d})
    async def review_panel(self,i):
        customers=await self.db.get('records',f'kind=eq.customers&data->>discord_id=eq.{i.user.id}&limit=100')
        ids={r['id'] for r in customers}
        orders=[r for r in await self.fetch_all('records','kind=eq.orders&data->>status=eq.Abgeschlossen&order=updated_at.desc,id') if r['data'].get('customer_id') in ids]
        if not orders:
            await i.response.send_message('Für dich ist noch kein abgeschlossener Auftrag vorhanden.',ephemeral=True);return
        options=[discord.SelectOption(label=str(r['data'].get('order_number') or r['name'])[:100],description=str(r['data'].get('service') or 'Abgeschlossener Auftrag')[:100],value=r['id']) for r in orders[:25]]
        view=discord.ui.View(timeout=None);view.add_item(discord.ui.Select(custom_id='nova:review_pick:self',placeholder='Deinen Auftrag auswählen',options=options))
        await i.response.send_message('Wähle deinen eigenen abgeschlossenen Auftrag aus.'+(' Die letzten 25 werden angezeigt.' if len(orders)>25 else ''),view=view,ephemeral=True)
    async def review(self,i,id):
        order=await self.record(id,'orders');d=order['data']
        customer=await self.record(d['customer_id'],'customers')
        if d.get('status')!='Abgeschlossen' or str(i.user.id)!=customer['data'].get('discord_id'): raise ValueError('Kein eigener abgeschlossener Auftrag')
        old=await self.db.get('records',f'kind=eq.reviews&data->>order_id=eq.{id}&limit=1')
        previous=old[0]['data'] if old else {}
        modal=discord.ui.Modal(title='Deine LiveryLab-Bewertung')
        stars=discord.ui.TextInput(label='Sterne (1 bis 5)',max_length=1,default=str(previous.get('stars',5)))
        feedback=discord.ui.TextInput(label='Dein Feedback',style=discord.TextStyle.paragraph,max_length=2000,default=previous.get('feedback',''))
        consent=discord.ui.TextInput(label='Anonym veröffentlichen? JA oder NEIN',max_length=4,default='JA' if previous.get('consent') else 'NEIN')
        for item in (stars,feedback,consent): modal.add_item(item)
        async def submit(interaction):
            await interaction.response.defer(ephemeral=True)
            try:
                n=int(stars.value)
                if n not in range(1,6) or consent.value.upper() not in ('JA','NEIN'): raise ValueError('Bitte 1–5 Sterne und JA oder NEIN angeben')
                payload={'kind':'reviews','name':f"Bewertung {d.get('order_number',id)}",'data':{'order_id':id,'discord_id':str(i.user.id),'stars':n,'feedback':feedback.value,'service':d.get('service',''),'consent':consent.value.upper()=='JA','approved':False}}
                if old: await self.db.patch('records',f"id=eq.{old[0]['id']}",payload)
                else: await self.db.insert('records',payload)
                await interaction.followup.send('Danke! Deine Bewertung wurde gespeichert. Änderungen sind über denselben Button möglich.',ephemeral=True)
            except Exception as e: await interaction.followup.send(str(e),ephemeral=True)
        modal.on_submit=submit
        await i.response.send_modal(modal)
    async def review_application(self,p,actor):
        rows=await self.db.get('application_sessions',f"id=eq.{quote(str(p['session_id']))}&limit=1")
        if not rows:raise ValueError('Bewerbung fehlt')
        s=rows[0];decision=application_transition(s['status'],p['decision'])
        note=str(p.get('reason',''))[:1500]
        answers=dict(s['answers'] or {})
        history=list(answers.get('_review_history',[]))[-19:]
        history.append({'decision':decision,'message':note,'at':datetime.now(timezone.utc).isoformat()})
        answers['_review_history']=history
        if self.guild_id==GUILD and decision=='accepted' and s['form_id'] in FORMS:
            answers['_entry_role_grant']={'state':'pending','name':FORMS[s['form_id']],'approved_by':str(actor)}
        if decision=='question':
            if not note.strip():raise ValueError('Bitte eine konkrete Rückfrage eingeben')
            answers['_pending_question']=note
        else:answers.pop('_pending_question',None)
        updated=await self.db.patch('application_sessions',f"id=eq.{s['id']}&status=eq.{s['status']}&page=eq.{s['page']}",{'status':decision,'answers':answers,'page':s['page']+1})
        if not updated:raise ValueError('Bewerbung wurde gleichzeitig geändert')
        form=await self.record(s['form_id'],'forms')
        await self.event_log('Bewerbung ausgewertet',{'session_id':s['id'],'decision':decision,'reason':note,'actor':str(actor)})
        notification={'accepted':'angenommen','rejected':'abgelehnt','question':'Rückfrage','interview':'Bewerbungsgespräch'}[decision]
        delivery='DM zugestellt'
        try:
            user=await self.fetch_user(snowflake(s['user_id']))
            lang='de'
            kwargs={}
            if decision=='question':
                view=discord.ui.View(timeout=None);view.add_item(discord.ui.Button(label=tr('Rückfrage beantworten',lang),custom_id=f"nova:application_reply:{s['id']}"));kwargs['view']=view
            heading=f"Bewerbung {form['name']}: {notification}."
            await user.send((heading+'\n'+note)[:2000],**kwargs)
        except discord.HTTPException:delivery='DM nicht zustellbar'
        if self.guild_id==GUILD and decision=='accepted' and s['form_id'] in FORMS:
            async with self.locks.setdefault('application-role:'+s['id'],asyncio.Lock()):
                try:
                    current=(await self.db.get('application_sessions',f"id=eq.{s['id']}&limit=1"))[0]
                    await self.application_entry_role(current)
                    delivery+='; Einstiegsrolle bearbeitet'
                except Exception:
                    log.exception('Einstiegsrolle wird erneut versucht')
                    delivery+='; Einstiegsrolle ausstehend – automatischer Wiederholungsversuch'
        elif self.guild_id!=GUILD and decision=='accepted' and p.get('grant_role') is True and form['data'].get('accepted_role_id'):
            try:
                g=self.guild();member=await g.fetch_member(snowflake(s['user_id']));role=g.get_role(snowflake(form['data']['accepted_role_id']))
                if self.guild_id==GUILD and role and role.id in (MEMBER,CUSTOMER):raise ValueError('Mitglieds- und Kundenrolle nur durch Verifizierung bzw. Zahlung')
                if not safe_role(role,g,self.config.get('security',{}).get('protected_roles',[])):raise ValueError('Rolle nicht sicher zuweisbar')
                await member.add_roles(role,reason='LiveryLab Bewerbung angenommen')
                delivery+='; Rolle vergeben'
            except Exception:delivery+='; Rolle NICHT vergeben – manuell prüfen'
        return notification+'; '+delivery
    async def application_reply(self,i,id):
        rows=await self.db.get('application_sessions',f"id=eq.{quote(str(id))}&user_id=eq.{i.user.id}&status=eq.question&limit=1")
        if not rows:raise ValueError('Keine offene eigene Rückfrage')
        s=rows[0];answers=dict(s['answers'] or {});question=answers.get('_pending_question')
        if not question:raise ValueError('Keine offene Rückfrage')
        lang='de'
        modal=discord.ui.Modal(title=tr('Rückfrage zur Bewerbung',lang))
        answer=discord.ui.TextInput(label=tr('Deine Antwort',lang),placeholder=str(question)[:100],style=discord.TextStyle.paragraph,max_length=2000)
        modal.add_item(answer)
        async def submit(interaction):
            await interaction.response.defer(ephemeral=True)
            try:
                if not answer.value.strip():raise ValueError('Bitte eine Antwort eingeben')
                replies=list(answers.get('_replies',[]))[-19:]
                replies.append({'question':question,'answer':answer.value,'at':datetime.now(timezone.utc).isoformat()})
                payload={**answers,'_replies':replies};payload.pop('_pending_question',None)
                changed=await self.db.patch('application_sessions',f"id=eq.{s['id']}&user_id=eq.{interaction.user.id}&status=eq.question&page=eq.{s['page']}",{'answers':payload,'status':'submitted','page':s['page']+1})
                await interaction.followup.send('Antwort gespeichert. Dein Team prüft sie.' if changed else 'Die Rückfrage wurde inzwischen geändert.',ephemeral=True)
            except Exception:log.exception('Rückfrage fehlgeschlagen');await interaction.followup.send('Antwort konnte nicht gespeichert werden. Bitte erneut versuchen.',ephemeral=True)
        modal.on_submit=submit
        await i.response.send_modal(modal)
    async def application(self,i,id):
        r=await self.record(id,'forms');d=r['data']
        if not d.get('enabled',True):raise ValueError('Bewerbungen geschlossen')
        lang='de'
        questions=d.get('questions',[])
        if not 1<=len(questions)<=200:raise ValueError('Formular benötigt 1–200 Fragen')
        sessions=await self.db.get('application_sessions',f'form_id=eq.{id}&user_id=eq.{i.user.id}')
        s=sessions[0] if sessions else (await self.db.insert('application_sessions',{'form_id':id,'user_id':str(i.user.id),'cursor':0,'questions_snapshot':questions}))[0]
        if s['status']=='question':await self.application_reply(i,s['id']);return
        if s['status']!='draft':
            status={'submitted':'🟣 Eingereicht · wartet auf Prüfung','interview':'📅 Gespräch vorgesehen','accepted':'✅ Angenommen','rejected':'❌ Abgelehnt'}.get(s['status'],s['status'])
            await i.response.send_message(tr(f"**{r['name']}**\nStatus: {status}",lang),ephemeral=True);return
        questions=s.get('questions_snapshot') or questions
        cursor=s.get('cursor') if s.get('cursor') is not None else s['page']*5
        if not 0<=cursor<len(questions):raise ValueError('Formular enthält keine weiteren Fragen')
        q=questions[cursor];kind=q.get('type','short')
        if kind in ('boolean','choice','multi'):
            opts=['Ja','Nein'] if kind=='boolean' else q.get('options',[])
            if not isinstance(opts,list) or not 1<=len(opts)<=25 or any(not str(v).strip() or len(str(v))>100 for v in opts):raise ValueError('Ungültige Auswahlfrage')
            options=[discord.SelectOption(label=str(v),value=str(n),**application_option(v)) for n,v in enumerate(opts)]
            if not q.get('required',True) and len(options)<25:options.append(discord.SelectOption(label='Überspringen',value='skip'))
            view=discord.ui.View(timeout=None);view.add_item(discord.ui.Select(custom_id=f'nova:apply_pick:{id}:{cursor}',placeholder='Wähle deine Antwort …',options=options,min_values=1,max_values=len(opts) if kind=='multi' else 1))
            embed=discord.Embed(title=f"📋 Team-Bewerbung · Frage {cursor+1}/{len(questions)}",description=f"**{q['label']}**\nWähle unten deine Antwort.",color=9133302).set_footer(text="LiveryLab · Deine Angaben bleiben privat")
            await i.response.send_message(embed=localize_embed(embed,lang),view=localize_view(view,lang),ephemeral=True);return
        subset=[]
        for q in questions[cursor:cursor+5]:
            if q.get('type') in ('boolean','choice','multi'):break
            subset.append(q)
        modal=discord.ui.Modal(title=tr(r['name'],lang)[:45])
        for idx,q in enumerate(subset):
            maximum=max(1,min(4000,int(q.get('max',1000))))
            minimum=max(0,min(maximum,int(q.get('min',0))))
            modal.add_item(discord.ui.TextInput(label=tr(q['label'],lang)[:45],style=discord.TextStyle.paragraph if q.get('type')=='long' else discord.TextStyle.short,required=q.get('required',True),min_length=minimum,max_length=maximum,default=(s.get('answers') or {}).get(str(cursor+idx))))
        async def submit(interaction):
            await interaction.response.defer(ephemeral=True)
            try:
                values=[normalize_answer(q,item.value) for q,item in zip(subset,modal.children)]
                await NovaBot.save_application_step(self,interaction,id,s,questions,cursor,values)
            except Exception:
                log.exception('Bewerbungsschritt fehlgeschlagen')
                await interaction.followup.send(tr('Antwort konnte nicht gespeichert werden. Bitte Formular erneut öffnen.',lang),ephemeral=True)
        modal.on_submit=submit
        await i.response.send_modal(modal)
    async def save_application_step(self,i,id,s,questions,cursor,values):
        lang='de'
        answers=dict(s.get('answers') or {})
        for idx,v in enumerate(values):answers[str(cursor+idx)]=v
        next_cursor=cursor+len(values);done=next_cursor>=len(questions)
        updated=await self.db.patch('application_sessions',f"id=eq.{s['id']}&user_id=eq.{i.user.id}&status=eq.draft&page=eq.{s['page']}",{'answers':answers,'page':s['page']+1,'cursor':next_cursor,'questions_snapshot':questions,'status':'submitted' if done else 'draft'})
        if not updated:await i.followup.send('Dieser Schritt wurde bereits gespeichert. Öffne das Formular erneut.',ephemeral=True);return
        v=discord.ui.View(timeout=None)
        if not done:v.add_item(discord.ui.Button(label=tr('Weiter',lang),emoji='➡️',style=discord.ButtonStyle.primary,custom_id=f'nova:apply:{id}'))
        await i.followup.send(tr('✅ Bewerbung erfolgreich eingereicht! Wir prüfen deine Angaben intern und melden uns per Direktnachricht. Du kannst deinen Status jederzeit über den Bewerbungsbutton abrufen.',lang) if done else f'Zwischenstand gespeichert ({next_cursor}/{len(questions)}).',view=v,ephemeral=True)
    async def application_pick(self,i,token):
        id,pos=token.rsplit(':',1);cursor=int(pos);r=await self.record(id,'forms')
        if not r['data'].get('enabled',True):raise ValueError('Bewerbungen geschlossen')
        rows=await self.db.get('application_sessions',f'form_id=eq.{id}&user_id=eq.{i.user.id}&status=eq.draft&limit=1')
        if not rows:raise ValueError('Kein offener Zwischenstand')
        s=rows[0];questions=s.get('questions_snapshot') or r['data'].get('questions',[])
        current=s.get('cursor') if s.get('cursor') is not None else s['page']*5
        if current!=cursor or not 0<=cursor<len(questions):raise ValueError('Frage wurde bereits beantwortet. Öffne das Formular erneut.')
        q=questions[cursor];kind=q.get('type')
        if kind not in ('boolean','choice','multi'):raise ValueError('Keine Auswahlfrage')
        options=['Ja','Nein'] if kind=='boolean' else q.get('options',[])
        selected=i.data.get('values',[])
        if selected==['skip'] and not q.get('required',True):value=''
        else:
            ids=sorted(set(int(v) for v in selected))
            if not ids or any(n<0 or n>=len(options) for n in ids) or kind!='multi' and len(ids)!=1:raise ValueError('Ungültige Auswahl')
            value=', '.join(str(options[n]) for n in ids)
        await i.response.defer(ephemeral=True)
        await NovaBot.save_application_step(self,i,id,s,questions,cursor,[value])
    async def on_interaction(self,i):
        if i.type!=discord.InteractionType.component or not i.data.get('custom_id','').startswith(('nova:','ll10:')): return
        try:
            _,action,id=i.data['custom_id'].split(':',2)
            if action=='select':
                if i.guild_id!=self.guild_id or len(i.data.get('values',[]))!=1:raise ValueError('Ungültige Auswahl')
                action,id=i.data['values'][0].split(':',1)
                if action not in ('ticket','apply','role','verify','review','faq'):raise ValueError('Unbekannte Auswahl')
            if action=='application_reply':
                if i.guild_id not in (None,self.guild_id):raise ValueError('Falscher Server')
                await self.application_reply(i,id);return
            if action=='ticket_rating':
                await self.ticket_rating(i,id);return
            if action=='review':
                if self.guild_id==GUILD or self.config.get('settings',{}).get('ticket_reviews_only'):raise ValueError('Bewertungen sind nur am Ende einer eigenen Bestellung möglich')
                if id=='self':
                    if i.guild_id!=self.guild_id:raise ValueError('Falscher Server')
                    await self.review_panel(i);return
                await self.review(i,id);return
            if action=='review_pick':
                if self.guild_id==GUILD or self.config.get('settings',{}).get('ticket_reviews_only'):raise ValueError('Bewertungen sind nur am Ende einer eigenen Bestellung möglich')
                if i.guild_id!=self.guild_id or len(i.data.get('values',[]))!=1:raise ValueError('Ungültige Auswahl')
                await self.review(i,i.data['values'][0]);return
            if i.guild_id!=self.guild_id: raise ValueError('Falscher Server')
            if action in MODULE_ACTIONS:await self.modules_interaction(i,action,id);return
            if action=='customer_lookup' and id=='open':await self.customer_lookup_form(i);return
            if action=='order_work':await self.order_work_button(i,id);return
            if action=='order_dev':await self.shop_dev_action(i,id);return
            if action=='order_review_skip':await self.shop_review_skip(i,id);return
            if action=='order_manage':await self.shop_manage_menu(i,id);return
            if action=='order_info':await self.order_info_button(i,id);return
            if action=='store_admin':await self.store_admin_button(i,id);return
            if action=='giveaway_entry':await self.giveaway_entry(i,id);return
            if action=='honeypot':await self.studio_honeypot_button(i,id);return
            if action=='security_contain':await self.studio_security_contain(i,id);return
            if self.guild_id==GUILD and action=='verify':await self.studio_math_verify(i,id);return
            if self.guild_id==GUILD and action=='role' and privileged_role(id,self.config):raise ValueError('Diese Rolle wird ausschließlich durch das Team oder die Verifizierung vergeben')
            if action=='shop': await self.shop_detail(i,id);return
            if action=='shop_pick': await self.shop_pick(i,id);return
            if action=='shop_order': await self.shop_order(i,id);return
            if action in ('offer_accept','offer_decline'):
                await self.offer_answer(i,action,id);return
            if action=='apply': await self.application(i,id);return
            if action=='apply_pick':await self.application_pick(i,id);return
            if action=='ticket':
                if self.guild_id==GUILD and id in (*PRODUCT_CATEGORIES,CUSTOM_CATEGORY):
                    raise ValueError('Bestellungen bitte ausschließlich über das Preis- & Leistungs-Panel öffnen')
                if self.guild_id==GUILD and id==record_id(71):
                    await self.customer_support_form(i);return
                if self.guild_id==GUILD:
                    # Acknowledge immediately; database and Discord requests can exceed the 3s interaction deadline.
                    await i.response.defer(ephemeral=True)
                    await self.open_ticket(i,id)
                else:await self.ticket_form(i,id)
                return
            if action in ('ticket_handoff','ticket_handoff_pick','ticket_handoff_accept','ticket_handoff_decline','ticket_delete_prompt','ticket_delete_confirm','ticket_complete','ticket_complete_confirm','ticket_payment','ticket_payment_confirm','ticket_payment_finish','ticket_payment_finish_confirm'):
                await self.ticket_special(i,action[7:],id);return
            await i.response.defer(ephemeral=True)
            if action.startswith('ticket_'):
                if self.guild_id==GUILD:
                    await self.interaction_ticket(i,int(id),repair_controls=action in ('ticket_claim','ticket_release','ticket_close'))
                await i.followup.send(await self.ticket_action(int(id),action[7:],i.user),ephemeral=True);return
            if action=='vote':
                async with self.locks.setdefault(f'poll:{id}',asyncio.Lock()):
                    r=await self.record(id,'polls');choices=poll_choices(r['data'],i.data.get('values',[]),[role.id for role in i.user.roles])
                    if not i.message or str(i.message.id)!=str(r['data'].get('message_id')):raise ValueError('Diese Umfrage-Nachricht ist nicht mehr aktuell')
                    await self.db.insert('votes',{'poll_id':id,'user_id':str(i.user.id),'choices':choices},True)
                    result=await self.poll_result(r)
                    await i.message.edit(embed=discord.Embed(title=r['name'][:256],description=result,color=9133302))
                await i.followup.send('Stimme gespeichert. Erneutes Abstimmen ersetzt deine Auswahl.',ephemeral=True);return
            if action in ('role','verify'):
                settings=self.config.get('settings',{});role=i.guild.get_role(snowflake(id))
                if str(id) not in list(map(str,settings.get('self_role_ids',[]))) or not safe_role(role,i.guild,self.config.get('security',{}).get('protected_roles',[])): raise ValueError('Rolle nicht freigegeben')
                if action=='verify':
                    if role not in i.user.roles:await i.user.add_roles(role,reason='LiveryLab Verifizierung')
                    for rid in settings.get('unverified_role_ids',[]):
                        old=i.guild.get_role(snowflake(rid))
                        if old!=role and old in i.user.roles and safe_role(old,i.guild,self.config.get('security',{}).get('protected_roles',[])):await i.user.remove_roles(old,reason='LiveryLab Verifizierung')
                elif role in i.user.roles: await i.user.remove_roles(role)
                else: await i.user.add_roles(role)
                await i.followup.send('Rollen aktualisiert.',ephemeral=True);return
            raise ValueError('Aktion noch nicht verfügbar')
        except Exception as e:
            log.exception('Interaktion fehlgeschlagen')
            if i.guild_id==self.guild_id and not isinstance(e,ValueError):
                await self.event_log('Bot-Fehler · Interaktion',{'actor_id':str(i.user.id),'channel_id':str(i.channel_id),'error_type':type(e).__name__})
            lang='de'
            message=tr(str(e)[:500],lang)
            if i.response.is_done(): await i.followup.send(message,ephemeral=True)
            else: await i.response.send_message(message,ephemeral=True)
    async def on_message(self,m):
        if not m.guild or m.guild.id!=self.guild_id:return
        if await self.studio_honeypot_message(m):return
        if m.author.bot:return
        await self.modules_message(m)
        d=self.config.get('security',{})
        if not d.get('enabled'): return
        if any(str(r.id) in list(map(str,d.get('whitelist_roles',[]))) for r in m.author.roles) or await self.team(m.author): return
        if not self.intents.message_content:return
        hit=(d.get('anti_link') and ('https://' in m.content or 'http://' in m.content)) or any(w.lower() in m.content.lower() for w in d.get('words',[]) if w)
        now=asyncio.get_running_loop().time();queue=self.spam[m.author.id]
        queue.append(now)
        while queue and queue[0]<now-8: queue.popleft()
        if d.get('anti_spam') and len(queue)>6: hit=True
        if len(self.spam)>2000:
            self.spam=defaultdict(deque,{k:v for k,v in self.spam.items() if v and v[-1]>now-60})
        if hit:
            try:
                await m.delete();await self.event_log('Nachricht gefiltert',{'user_id':str(m.author.id),'channel_id':str(m.channel.id),'message_id':str(m.id)})
            except discord.Forbidden: log.warning('Moderationsberechtigung fehlt')

bot=NovaBot() if __name__=='__main__' else None
if bot:
    @bot.tree.command(name='hilfe',description='LiveryLab Business Hilfe')
    async def help_command(i:discord.Interaction):
        await i.response.send_message('Nutze die Serverpanels für Tickets und Bewerbungen. Das Team hilft bei Fragen.',ephemeral=True)
    @bot.tree.command(name='ticket',description='Ticket verwalten (Team)')
    @discord.app_commands.choices(aktion=[discord.app_commands.Choice(name=n,value=v) for n,v in [('Übernehmen','claim'),('Freigeben','release'),('Schließen','close'),('Wieder öffnen','reopen')]])
    async def ticket_command(i:discord.Interaction,nummer:int,aktion:str,grund:str='Keine Angabe'):
        await i.response.defer(ephemeral=True)
        try:
            if bot.guild_id==GUILD:await bot.interaction_ticket(i,nummer)
            await i.followup.send(await bot.ticket_action(nummer,aktion,i.user,grund),ephemeral=True)
        except Exception as e: await i.followup.send(str(e),ephemeral=True)
    @bot.tree.command(name='ticket-preis',description='Custom-Anfrage: individuelles Angebot erstellen')
    async def price_command(i:discord.Interaction):
        try:await bot.price_menu(i)
        except Exception as e:
            if i.response.is_done():await i.followup.send(str(e)[:300],ephemeral=True)
            else:await i.response.send_message(str(e)[:300],ephemeral=True)
    @bot.tree.command(name='bewerbungen',description='Administration: offene Bewerbungen anzeigen')
    async def applications_command(i:discord.Interaction):
        await i.response.defer(ephemeral=True)
        try:
            await bot.check_price_admin(i)
            rows=await bot.db.get('application_sessions','status=in.(submitted,question,interview)&limit=20&order=id')
            if not rows:await i.followup.send('Keine offenen Bewerbungen.',ephemeral=True);return
            for offset in range(0,len(rows),5):
                embed=discord.Embed(title='📋 Offene Bewerbungen',color=0x8B5CF6)
                for s in rows[offset:offset+5]:
                    r=await bot.record(s['form_id'],'forms')
                    embed.add_field(name=f"{r['name']} · {s['status']}",value=f"<@{s['user_id']}>\\nID: `{s['id']}`",inline=False)
                await i.followup.send(embed=embed,ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
        except Exception as e:await i.followup.send(str(e)[:300],ephemeral=True)
    @bot.tree.command(name='bewerbung',description='Administration: Bewerbung ansehen oder entscheiden')
    @discord.app_commands.choices(aktion=[discord.app_commands.Choice(name=n,value=v) for n,v in [('Ansehen','view'),('Annehmen','accepted'),('Ablehnen','rejected'),('Rückfrage','question'),('Gespräch','interview')]])
    async def application_command(i:discord.Interaction,kennung:str,aktion:str='view',grund:str=''):
        await i.response.defer(ephemeral=True)
        try:
            await bot.check_price_admin(i)
            from uuid import UUID
            sid=str(UUID(kennung))
            rows=await bot.db.get('application_sessions',f'id=eq.{sid}&limit=1')
            if not rows:raise ValueError('Bewerbung nicht gefunden')
            s=rows[0];r=await bot.record(s['form_id'],'forms')
            if aktion=='view':
                questions=s.get('questions_snapshot') or r['data']['questions'];answers=s.get('answers') or {}
                for start in range(0,len(questions),5):
                    embed=discord.Embed(title=r['name'][:256],description=f"Status: {s['status']} · <@{s['user_id']}>",color=0x8B5CF6)
                    for idx,q in enumerate(questions[start:start+5],start):
                        embed.add_field(name=q['label'][:256],value=str(answers.get(str(idx)) or '—')[:800],inline=False)
                    await i.followup.send(embed=embed,ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
                return
            result=await bot.review_application({'session_id':sid,'decision':aktion,'reason':grund,'grant_role':False},str(i.user.id))
            await i.followup.send(result,ephemeral=True)
        except Exception as e:await i.followup.send(str(e)[:300],ephemeral=True)
    giveaway=discord.app_commands.Group(name='giveaway',description='Giveaways erstellen und verwalten')
    @giveaway.command(name='create',description='Administration: Giveaway gestalten und planen')
    @discord.app_commands.choices(gewinn=[discord.app_commands.Choice(name=v,value=k) for k,v in PRIZES.items()])
    @discord.app_commands.describe(start='Jetzt oder Datum JJJJ-MM-TT HH:MM (Berlin)',dauer_minuten='Laufzeit in Minuten',gewinner='Maximal 1–20 Gewinner',banner='Optionaler HTTPS-Banner',rolle='Optionale Teilnehmerrolle')
    async def giveaway_create(i:discord.Interaction,kanal:discord.TextChannel,gewinn:str,dauer_minuten:discord.app_commands.Range[int,1,43200],gewinner:discord.app_commands.Range[int,1,20]=1,start:str='jetzt',titel:str='LiveryLab Giveaway',beschreibung:str='Gewinne eine kostenlose LiveryLab-Leistung!',farbe:str='#4936A8',button:str='Teilnehmen / Austreten',banner:str='',rolle:discord.Role|None=None):
        await i.response.defer(ephemeral=True)
        try:await bot.create_giveaway(i,kanal,gewinn,dauer_minuten,gewinner,start,titel,beschreibung,farbe,button,banner,rolle)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @giveaway.command(name='list',description='Administration: Giveaways und Announcements anzeigen')
    async def giveaway_list(i:discord.Interaction):
        await i.response.defer(ephemeral=True)
        try:await bot.list_campaigns(i)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @giveaway.command(name='cancel',description='Administration: geplante oder aktive Kampagne abbrechen')
    async def giveaway_cancel(i:discord.Interaction,kennung:str):
        await i.response.defer(ephemeral=True)
        try:await bot.cancel_campaign(i,kennung)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    bot.tree.add_command(giveaway)
    @bot.tree.command(name='redeem',description='Deine persönlichen Giveaway-Gewinne anzeigen oder einlösen')
    async def redeem(i:discord.Interaction,code:str=''):
        await i.response.defer(ephemeral=True)
        try:await bot.redeem_gift(i,code)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='announcement',description='Administration: Ankündigung mit Vorschau und Zeitplan erstellen')
    @discord.app_commands.describe(start='Jetzt oder Datum JJJJ-MM-TT HH:MM (Berlin)',banner='Optionaler HTTPS-Banner',link='Optionaler HTTPS-Link')
    async def announcement(i:discord.Interaction,kanal:discord.TextChannel,titel:str,text:str,start:str='jetzt',farbe:str='#4936A8',banner:str='',link:str='',link_text:str='Mehr erfahren'):
        await i.response.defer(ephemeral=True)
        try:await bot.create_announcement(i,kanal,titel,text,start,farbe,banner,link,link_text)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='myorders',description='Eigene Bestellungen anzeigen oder Support dazu öffnen')
    async def myorders(i:discord.Interaction,nummer:int|None=None,support:bool=False):
        if support:
            try:await bot.customer_support_form(i)
            except Exception:
                if not i.response.is_done():await i.response.send_message('Kunden-Support konnte nicht geöffnet werden.',ephemeral=True)
            return
        await i.response.defer(ephemeral=True)
        try:await bot.my_orders(i,nummer,support)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='order',description='Bestellung anzeigen oder Entwickler zuweisen')
    async def order(i:discord.Interaction,entwickler:discord.Member|None=None):
        await i.response.defer(ephemeral=True)
        try:
            if entwickler:await bot.order_assign(i,entwickler)
            else:await i.followup.send(embed=order_card(await bot.store_ticket(i)),ephemeral=True)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='offer',description='Individuelles Angebot im Bestellticket erstellen')
    async def offer(i:discord.Interaction):
        try:await bot.price_menu(i)
        except Exception as e:await i.response.send_message(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='payment',description='Nach Fertigstellung Zahlungsaufforderung erstellen')
    async def payment(i:discord.Interaction,methode:str=''):
        await i.response.defer(ephemeral=True)
        try:await bot.order_payment_request(i,methode)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='deliver',description='Bestätigte Bestellung nach Übergabe abschließen')
    async def deliver(i:discord.Interaction):
        try:
            t=await bot.store_ticket(i,admin=True)
            await bot.ticket_special(i,'complete',str(t['id']))
        except Exception as e:
            if i.response.is_done():await i.followup.send(str(e)[:400],ephemeral=True)
            else:await i.response.send_message(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='queue',description='Private Bestellwarteschlange')
    async def queue_cmd(i:discord.Interaction):
        await i.response.defer(ephemeral=True)
        try:await bot.store_queue(i)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='revenue',description='Owner: bestätigte Zahlungen und Gesamtumsatz')
    async def revenue(i:discord.Interaction):
        await i.response.defer(ephemeral=True)
        try:await bot.store_revenue(i)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='customer',description='Owner: private Kundenhistorie und Zahlungen')
    async def customer(i:discord.Interaction,kunde:discord.Member):
        await i.response.defer(ephemeral=True)
        try:await bot.store_revenue(i,kunde)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='store',description='Owner: Store, Plätze, Preise und Zahlungsbedingungen verwalten')
    @discord.app_commands.choices(status=[discord.app_commands.Choice(name=n,value=v) for n,v in [('Offen','open'),('Pausiert','paused'),('Geschlossen','closed')]])
    async def store(i:discord.Interaction,status:str|None=None,plaetze:discord.app_commands.Range[int,1,100]|None=None,methoden:str|None=None,zahlungsfrist:discord.app_commands.Range[int,1,60]|None=None,supporttage:discord.app_commands.Range[int,0,365]|None=None,produkt:str='',preis:str='',aktiv:bool|None=None):
        await i.response.defer(ephemeral=True)
        try:await bot.store_manage(i,status,plaetze,methoden,zahlungsfrist,supporttage,produkt,preis,aktiv)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='admin',description='Owner: privates LiveryLab Admin Center')
    async def admin_cmd(i:discord.Interaction):
        await i.response.defer(ephemeral=True)
        try:await bot.store_admin_panel(i)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='portfolio',description='Owner: Referenzprojekt mit Vorschau veröffentlichen')
    async def portfolio(i:discord.Interaction,titel:str,beschreibung:str,link:str=''):
        await i.response.defer(ephemeral=True)
        try:await bot.store_portfolio(i,titel,beschreibung,link)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='teamstats',description='Owner: private Entwicklerstatistiken')
    async def teamstats(i:discord.Interaction):
        await i.response.defer(ephemeral=True)
        try:await bot.store_team_stats(i)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    coupon=discord.app_commands.Group(name='coupon',description='Persönliche Rabattcodes verwalten und einlösen')
    @coupon.command(name='create',description='Owner: persönlichen einmaligen Rabattcode erstellen')
    async def coupon_create(i:discord.Interaction,kunde:discord.Member,rabatt:discord.app_commands.Range[int,1,90],tage:discord.app_commands.Range[int,1,365]=30):
        await i.response.defer(ephemeral=True)
        try:await bot.coupon_create(i,kunde,rabatt,tage)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @coupon.command(name='use',description='Persönlichen Rabatt im eigenen Bestellticket reservieren')
    async def coupon_use(i:discord.Interaction,code:str):
        await i.response.defer(ephemeral=True)
        try:await bot.coupon_use(i,code)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @coupon.command(name='clear',description='Reservierten Gutschein vor Angebotsannahme entfernen')
    async def coupon_clear(i:discord.Interaction):
        await i.response.defer(ephemeral=True)
        try:await bot.coupon_clear(i)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    bot.tree.add_command(coupon)
    referral=discord.app_commands.Group(name='referral',description='Empfehlungen und persönliche Codes')
    @referral.command(name='code',description='Eigenen Empfehlungscode anzeigen')
    async def referral_code(i:discord.Interaction):
        await i.response.defer(ephemeral=True)
        try:await bot.referral_code(i)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @referral.command(name='use',description='Empfehlung vor erster Zahlung registrieren')
    async def referral_use(i:discord.Interaction,code:str):
        await i.response.defer(ephemeral=True)
        try:await bot.referral_use(i,code)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @referral.command(name='stats',description='Owner: registrierte Empfehlungen auswerten')
    async def referral_stats(i:discord.Interaction):
        await i.response.defer(ephemeral=True)
        try:await bot.referral_stats(i)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    bot.tree.add_command(referral)
    @bot.tree.command(name='loyalty',description='Owner: Stammkundenrabatt festlegen')
    async def loyalty(i:discord.Interaction,rabatt:discord.app_commands.Range[int,0,90]):
        await i.response.defer(ephemeral=True)
        try:await bot.loyalty_settings(i,rabatt)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    @bot.tree.command(name='backup',description='Owner: verschlüsselte Datenbanksicherung einrichten')
    async def backup(i:discord.Interaction):
        await i.response.defer(ephemeral=True)
        try:
            await bot.store_owner(i)
            await i.followup.send('Verschlüsselte Datenbanksicherung: GitHub Actions → NovaLab encrypted database backup. Benötigt die Repository-Secrets NOVALAB_BACKUP_DSN und NOVALAB_BACKUP_PASSPHRASE. Täglicher Export der Anwendungsschemas; Auth, Storage und Wiederherstellung separat prüfen. Keine Kundendaten in Discord.',ephemeral=True)
        except Exception as e:await i.followup.send(str(e)[:400],ephemeral=True)
    register_module_commands(bot)
    bot.run(os.environ['DISCORD_TOKEN'],log_handler=None)
