"""LiveryLab security: unconditional honeypot cleanup, audit detection, owner-confirmed containment."""
import asyncio, json, logging
from collections import defaultdict, deque
from datetime import datetime, timezone, timedelta
import discord
from studio_i18n import tr
from studio_launch import GUILD, record_id
from studio_verify import HONEYPOT, MEMBER
from features import DANGEROUS_PERMISSIONS

log=logging.getLogger('novalab')
ALERT_CHANNEL=1576520890395398164
PANEL_ID=1576526327144779862
PANEL=json.loads("{\"content\":\"\",\"embeds\":[{\"title\":\"🍯 LIVERYLAB | SECURITY HONEYPOT\",\"description\":\"**GESCHÜTZTER SICHERHEITSKANAL**\\nDieser Kanal dient ausschließlich der Erkennung von Spam und verdächtigen Aktivitäten. Bitte schreibe hier nichts.\",\"color\":3477852,\"fields\":[{\"name\":\"🛡️ Aktiver Schutz\",\"value\":\"Nachrichten werden automatisch gelöscht – unabhängig von der Rolle. Auch Klicks auf den Sicherheitsbutton werden protokolliert.\",\"inline\":false},{\"name\":\"✅ Du möchtest auf den Server?\",\"value\":\"Verifiziere dich im <#1576520828546191381>. Falls du schon verifiziert bist, nutze den normalen Support.\",\"inline\":false}],\"footer\":{\"text\":\"LIVERYLAB STUDIOS • Security System\"},\"image\":{\"url\":\"https://akraniss05.github.io/NovaLab-Studis-Own-Bot/panels/honeypot.png\"}}],\"buttons\":[{\"label\":\"Sicherheitshinweis\",\"emoji\":\"🛡️\",\"action\":\"honeypot\",\"target\":\"1576520827451605216\",\"style\":2}],\"selects\":[]}")
CRITICAL={'channel_delete','role_delete','kick','ban','member_prune','webhook_create','webhook_delete','bot_add','guild_update','channel_create','role_create'}
ELEVATED=('administrator','manage_guild','manage_roles','manage_channels','ban_members','kick_members','manage_webhooks')
def privileged_permissions(p):
    return bool(p and any(getattr(p,k,False) for k in ELEVATED))
def classify_audit(entry,roles=()):
    action=entry.action.name
    if action=='role_update':
        before=getattr(entry.before,'permissions',None);after=getattr(entry.after,'permissions',None)
        if after and any(getattr(after,k,False) and not getattr(before,k,False) for k in ELEVATED):
            return action, bool(after.administrator and not getattr(before,'administrator',False))
        return None
    if action=='member_role_update':
        added={r.id for r in getattr(entry.after,'roles',[])}-{r.id for r in getattr(entry.before,'roles',[])}
        granted=[r for r in roles if r.id in added and privileged_permissions(r.permissions)]
        if granted:return action,any(r.permissions.administrator for r in granted)
        return None
    if action in ('overwrite_create','overwrite_update','overwrite_delete'):
        return action,False
    if action in CRITICAL:return action,False
    return None

class StudioSecurity:
    async def security_alert_channel(self):
        c=await self.private_alert_channel(str(ALERT_CHANNEL))
        if not isinstance(c,discord.TextChannel) or c.category_id!=1576520885580603453:
            raise ValueError('Sicherheitskanal nicht eindeutig privat')
        role=c.guild.get_role(MEMBER)
        if role and c.permissions_for(role).view_channel:raise ValueError('Mitglieder können Sicherheitslogs sehen')
        return c
    def security_enabled(self,key):
        d=self.config.get('security',{})
        return self.guild_id==GUILD and d.get('enabled') and d.get(key)
    async def studio_security_setup(self):
        if self.guild_id!=GUILD:return
        r=await self.record(record_id(36),'panels');d=r['data']
        if getattr(self,'_security_panel_ready',False) and str(getattr(self,'_security_panel_id',''))==str(d.get('message_id')):
            try:
                await (await self.channel(str(HONEYPOT))).fetch_message(int(d['message_id']))
                return
            except discord.NotFound:
                self._security_panel_ready=False
        if str(d.get('channel_id'))!=str(HONEYPOT):raise ValueError('Honeypot-Kanal nicht eindeutig')
        c=await self.channel(str(HONEYPOT))
        if not isinstance(c,discord.TextChannel) or not c.permissions_for(c.guild.me).manage_messages:raise ValueError('Honeypot benötigt Nachrichten verwalten')
        await self.security_alert_channel()
        new={**d,**PANEL}
        new['embeds']=[{k:v for k,v in e.items() if k not in ('image','footer')} for e in new['embeds']]
        msg=None
        if d.get('message_id'):
            try:msg=await c.fetch_message(int(d['message_id']))
            except discord.NotFound:pass
        if msg is not None:
            if msg.author.id!=self.user.id:raise ValueError('Honeypot-Panel gehört einem anderen Bot')
            await self.edit_panel(msg,new)
        else:
            msg=await c.send(**self.message(new))
        new['message_id']=str(msg.id)
        if new!=d and not await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':new}):raise RuntimeError('Honeypot gleichzeitig geändert')
        self._security_panel_id=msg.id
        self._security_panel_ready=True
        log.info('LiveryLab Honeypot aktiv: Panel %s',msg.id)
    async def honeypot_event(self,uid,kind,*,message_id=None,deleted=None):
        data={'user_id':str(uid),'channel_id':str(HONEYPOT),'trigger':kind}
        if message_id is not None:data.update(message_id=str(message_id),deleted=bool(deleted))
        await self.event_log('Honeypot · '+kind,data)
    async def studio_honeypot_message(self,m):
        if not self.security_enabled('honeypot') or m.channel.id!=HONEYPOT:return False
        # The single canonical security panel is the only retained message.
        if m.author.id==self.user.id:
            if m.id==getattr(self,'_security_panel_id',PANEL_ID):return True
            # A newly published panel may arrive before its ID has been saved.
            from studio_launch import component_ids
            if not getattr(self,'_security_panel_ready',False) and f'nova:honeypot:{HONEYPOT}' in component_ids(getattr(m,'components',[])):return True
        deleted=False
        try:
            await m.delete();deleted=True
        except discord.NotFound:deleted=True
        except discord.HTTPException:log.exception('Honeypot konnte Nachricht %s nicht löschen',m.id)
        await self.honeypot_event(m.author.id,'Nachricht',message_id=m.id,deleted=deleted)
        return True
    async def studio_honeypot_button(self,i,target):
        if not self.security_enabled('honeypot') or i.guild_id!=GUILD or i.channel_id!=HONEYPOT or str(target)!=str(HONEYPOT) or not i.message or str(i.message.id)!=str((await self.record(record_id(36),'panels'))['data'].get('message_id')) or i.message.author.id!=self.user.id:raise ValueError('Ungültiger Sicherheitsbutton')
        await i.response.send_message(tr('🛡️ Dieser Kanal ist nur für Sicherheit vorgesehen. Bitte nutze die Verifizierung oder den Support. Der Klick wurde protokolliert.','de'),ephemeral=True)
        await self.honeypot_event(i.user.id,'Button-Klick')
    async def studio_audit_event(self,entry):
        if not self.security_enabled('anti_nuke') or entry.guild.id!=GUILD:return
        actor=entry.user_id
        if not actor or actor==self.user.id:return
        action=classify_audit(entry,entry.guild.roles)
        if action is None:return
        now=datetime.now(timezone.utc)
        d=self.config.get('security',{})
        window=max(15,min(300,int(d.get('nuke_window',60))))
        threshold=max(2,min(20,int(d.get('nuke_threshold',3))))
        if (now-entry.created_at).total_seconds()>window:return
        async with self.locks.setdefault('studio:audit',asyncio.Lock()):
            seen=getattr(self,'_audit_seen',{})
            self._audit_seen={k:v for k,v in seen.items() if (now-v).total_seconds()<max(300,window)}
            if entry.id in self._audit_seen:return
            self._audit_seen[entry.id]=now
            events=getattr(self,'_security_events',defaultdict(deque));self._security_events=events
            alerts=getattr(self,'_security_alerts',{});self._security_alerts=alerts
            for uid,items in list(events.items()):
                retained=deque(x for x in items if (now-x[0]).total_seconds()<=window)
                if retained:events[uid]=retained
                else:events.pop(uid,None);alerts.pop(uid,None)
            q=events[actor];q.append((entry.created_at,action[0],entry.id))
            while len(q)>100:q.popleft()
            urgent=action[1]
            if not urgent and len(q)<threshold:return
            if not urgent and actor in alerts and (now-alerts[actor]).total_seconds()<window:return
            alerts[actor]=now
            detail={'actor_id':str(actor),'count':len(q),'window':window,'actions':[item[1] for item in q],'audit_entry_id':str(entry.id),'urgent':urgent}
        await self.event_log('Anti-Nuke · Alarm',detail)
        try:
            c=await self.security_alert_channel()
            embed=discord.Embed(title='🚨 ANTI-NUKE | Sicherheitsalarm',description=f'Benutzer: <@{actor}>\nID: `{actor}`',color=0xD7263D)
            embed.add_field(name='Auslöser',value='Neue Administratorberechtigung' if urgent else f'{len(q)} kritische Aktionen in {window} Sekunden',inline=False)
            embed.add_field(name='Aktivitäten',value='\n'.join(f'• {x[1]}' for x in list(q)[-10:]),inline=False)
            embed.add_field(name='Reaktion',value='Nur der Serverinhaber kann nach Prüfung gefährliche Rollen des Auslösers entziehen. Kein automatischer Bann.',inline=False)
            embed.set_footer(text=f'LiveryLab Security • Audit {entry.id}')
            view=discord.ui.View(timeout=None)
            if actor not in (entry.guild.owner_id,self.user.id):
                view.add_item(discord.ui.Button(label='Notfall: Rechte entziehen',style=discord.ButtonStyle.danger,custom_id=f'nova:security_contain:{actor}:{entry.id}'))
            await c.send(embed=embed,view=view,allowed_mentions=discord.AllowedMentions.none())
        except Exception:
            log.exception('Anti-Nuke-Alarm konnte nicht gesendet werden')
            await self.event_log('Anti-Nuke · Alarmzustellung fehlgeschlagen',detail)
    async def studio_audit_poll(self):
        if not self.security_enabled('anti_nuke'):return
        g=self.guild()
        if not g.me.guild_permissions.view_audit_log:raise ValueError('Anti-Nuke benötigt Audit-Log-Zugriff')
        d=self.config.get('security',{});window=max(15,min(300,int(d.get('nuke_window',60))))
        entries=[e async for e in g.audit_logs(limit=100,after=datetime.now(timezone.utc)-timedelta(seconds=window),oldest_first=False)]
        for e in reversed(entries):await self.studio_audit_event(e)
    async def studio_security_contain(self,i,target):
        if not self.security_enabled('anti_nuke') or i.guild_id!=GUILD or i.channel_id!=ALERT_CHANNEL or not await self.is_owner_member(i.user):raise ValueError('Nur der Owner darf Notfallrechte entziehen')
        await self.security_alert_channel()
        actor_s,entry_s=target.split(':',1)
        actor,entry_id=int(actor_s),int(entry_s)
        if actor in (i.guild.owner_id,self.user.id) or not i.message or i.message.author.id!=self.user.id or not any(e.footer.text in (f'LiveryLab Security • Audit {entry_id}',f'NovaLab Security • Audit {entry_id}') for e in i.message.embeds):raise ValueError('Ungültiger Sicherheitsalarm')
        # Bind the target to the actual audited actor.
        entries=[e async for e in i.guild.audit_logs(limit=100,after=datetime.now(timezone.utc)-timedelta(minutes=15))]
        if not any(e.id==entry_id and e.user_id==actor for e in entries):raise ValueError('Alarm älter als 15 Minuten oder Audit-Eintrag nicht verfügbar')
        member=await i.guild.fetch_member(actor);me=await i.guild.fetch_member(self.user.id)
        roles=[r for r in member.roles if not r.managed and not r.is_default() and r<me.top_role and privileged_permissions(r.permissions)]
        if not roles:
            await i.response.send_message('Keine entziehbaren gefährlichen Rollen gefunden. Verwaltete Rollen und höhere Rollen manuell prüfen.',ephemeral=True);return
        ids={r.id for r in roles}
        view=discord.ui.View(timeout=60)
        confirm=discord.ui.Button(label='Entzug bestätigen',style=discord.ButtonStyle.danger)
        async def submit(j):
            if j.guild_id!=GUILD or j.user.id!=i.user.id:
                await j.response.send_message('Nicht berechtigt.',ephemeral=True);return
            await j.response.defer(ephemeral=True)
            async with self.locks.setdefault(f'security:contain:{actor}',asyncio.Lock()):
                try:
                    current=await i.guild.fetch_member(actor);me=await i.guild.fetch_member(self.user.id)
                    if current.id in (i.guild.owner_id,me.id):raise ValueError('Geschützter Benutzer')
                    removable=[r for r in current.roles if r.id in ids and not r.managed and not r.is_default() and r<me.top_role and privileged_permissions(r.permissions)]
                    if not removable:raise ValueError('Keine bestätigten Rollen mehr entziehbar')
                    # Store exact removed-role candidates before modifying the member.
                    await self.event_log('Anti-Nuke · Entzug bestätigt',{'actor_id':str(actor),'confirmed_by':str(j.user.id),'audit_entry_id':str(entry_id),'roles':[str(r.id) for r in removable]})
                    await current.remove_roles(*removable,reason=f'LiveryLab Anti-Nuke: durch Serverinhaber bestätigt; Audit {entry_id}')
                    fresh=await i.guild.fetch_member(actor)
                    removed=[r for r in removable if r not in fresh.roles]
                    await self.event_log('Anti-Nuke · Rechte entzogen',{'actor_id':str(actor),'roles':[str(r.id) for r in removed],'remaining_privileged':privileged_permissions(fresh.guild_permissions)})
                    view.stop()
                    await j.followup.send(f'{len(removed)} Rolle(n) entfernt. Verbleibende kritische Rechte: '+('JA – manuell prüfen' if privileged_permissions(fresh.guild_permissions) else 'Nein'),ephemeral=True)
                except Exception as e:await j.followup.send(str(e)[:300],ephemeral=True)
        confirm.callback=submit;view.add_item(confirm)
        await i.response.send_message('Entfernt ausschließlich die folgenden gefährlichen Rollen von <@'+str(actor)+'>:\n'+'\n'.join(f'• {r.name} ({r.id})' for r in roles)[:1500]+'\nNur bestätigen, wenn die Audit-Aktivität tatsächlich unberechtigt war.',view=view,ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
