"""LiveryLab Modul-Center: Level & XP, TempVoice, Vorschläge, Custom Commands, FAQ,
automatische Antworten, native AutoMod-Regeln, Moderationsfälle und Dashboard-Aktionen.

Alle Einstellungen stammen aus records(kind='module_settings', name=<modul>) und werden
bei jedem Worker-Tick neu geladen. Buttons verwenden feste custom_ids (nova:...), damit sie
auch nach einem Neustart funktionieren.
"""
import asyncio, logging, random, re, uuid, secrets
from datetime import datetime, timezone, timedelta
import discord
from discord import app_commands
from core import snowflake
from features import safe_role
log=logging.getLogger('novalab')

MODULE_KINDS=('module_settings','custom_commands','faq','auto_replies')
MODULE_ACTIONS=frozenset({'suggest','sugg_vote','sugg_team','faq','faq_pick','tv'})
DEFAULTS={
 'levels':{'enabled':False,'xp_min':15,'xp_max':25,'cooldown':60,'voice_xp':True,'voice_xp_per_minute':4,'levelup_channel_id':'','levelup_message':'🎉 {user} ist jetzt **Level {level}**!','levelup_dm':False,'level_roles':[],'stack_roles':True,'ignored_channel_ids':[],'ignored_role_ids':[]},
 'tempvoice':{'enabled':False,'create_channel_id':'','category_id':'','name_template':'🔊 {displayname}','default_limit':0,'control_panel':True},
 'suggestions':{'enabled':False,'channel_id':'','team_role_ids':[],'dm_author':True,'create_thread':True,'panel':{'channel_id':'','title':'💡 Vorschläge','description':'Du hast eine Idee für LiveryLab? Reiche deinen Vorschlag ein – die Community stimmt ab und das Team entscheidet.','color':'#A855F7','button_label':'Vorschlag einreichen','emoji':'💡','image':''}},
 'custom_commands':{'enabled':False,'prefix':'!'},
 'faq':{'enabled':False,'panel':{'channel_id':'','title':'❓ Häufige Fragen','description':'Wähle unten eine Frage aus. Die Antwort siehst nur du.','color':'#EC4899','placeholder':'Frage auswählen …','image':''}},
 'auto_replies':{'enabled':False},
 'automod':{'enabled':False,'block_invites':True,'block_links':False,'allowed_domains':[],'words':[],'use_preset':True,'mention_limit':6,'spam_filter':True,'timeout_minutes':0,'alert_channel_id':'','exempt_role_ids':[],'exempt_channel_ids':[]},
 'moderation':{'enabled':True,'dm_on_action':True,'warn_escalation':[{'count':3,'minutes':60}]},
 'logging':{'disabled_categories':[]},
 'developer_center':{'availability':{}},
}
LEVEL_CAP=500

# ---------- Reine Hilfsfunktionen (getestet) ----------
def xp_for_next(level):
    level=max(0,int(level))
    return 5*level*level+50*level+100
def total_xp_for(level):
    return sum(xp_for_next(n) for n in range(max(0,int(level))))
def level_for_xp(xp):
    xp=max(0,int(xp));level=0
    while level<LEVEL_CAP and xp>=xp_for_next(level):
        xp-=xp_for_next(level);level+=1
    return level
def xp_progress(xp):
    level=level_for_xp(xp)
    return level,int(xp)-total_xp_for(level),xp_for_next(level)
def roll_xp(cfg,rng=random):
    low=max(1,min(500,int(cfg.get('xp_min',15))));high=max(low,min(500,int(cfg.get('xp_max',25))))
    return rng.randint(low,high)
def fill(text,values):
    return re.sub(r'\{(\w+)\}',lambda m:str(values.get(m[1],m[0])),str(text or ''))
def merged(key,data):
    base=DEFAULTS.get(key,{})
    out={**base,**(data or {})}
    if isinstance(base.get('panel'),dict):out['panel']={**base['panel'],**((data or {}).get('panel') or {})}
    return out
def color_int(value,default=0xA855F7):
    if isinstance(value,int):return max(0,min(0xFFFFFF,value))
    m=re.fullmatch(r'#?([0-9a-fA-F]{6})',str(value or '').strip())
    return int(m[1],16) if m else default
def https(value):
    v=str(value or '').strip()
    return v if v.startswith('https://') and len(v)<=1000 else None
def level_roles_for(level,rules):
    """Alle Rollen, deren Mindestlevel erreicht ist, aufsteigend sortiert."""
    valid=[]
    for r in rules or []:
        try:valid.append((int(r.get('level',0)),str(snowflake(r.get('role_id')))))
        except (ValueError,TypeError):continue
    return [rid for lvl,rid in sorted(valid) if lvl<=level]
INVITE_REGEX=r'(discord\.gg|discord(app)?\.com/invite)/[a-zA-Z0-9-]+'
def domain_regex(allowed):
    allowed=[re.escape(d.strip().lower().lstrip('*.')) for d in allowed or [] if re.fullmatch(r'[\w.*-]{1,100}',d.strip())]
    if not allowed:return r'https?://\S+'
    return r'https?://(?!(?:[\w-]+\.)*(?:'+'|'.join(allowed)+r')(?:/|$))\S+'
def automod_specs(cfg):
    """Gewünschte native Discord-AutoMod-Regeln (Name -> Spezifikation). Keine Netzaufrufe."""
    specs={}
    if not cfg.get('enabled'):return specs
    words=[w.strip()[:60] for w in cfg.get('words',[]) if isinstance(w,str) and w.strip()][:1000]
    patterns=[]
    if cfg.get('block_invites'):patterns.append(INVITE_REGEX)
    if cfg.get('block_links'):patterns.append(domain_regex(cfg.get('allowed_domains')))
    if words or patterns:specs['LiveryLab · Wort- & Linkfilter']={'type':'keyword','keywords':words,'regex':patterns[:10]}
    if cfg.get('use_preset'):specs['LiveryLab · Schimpfwörter']={'type':'preset'}
    if cfg.get('spam_filter'):specs['LiveryLab · Spam']={'type':'spam'}
    limit=int(cfg.get('mention_limit') or 0)
    if 1<=limit<=50:specs['LiveryLab · Erwähnungs-Spam']={'type':'mention','limit':limit}
    return specs
def match_reply(text,rules):
    t=(text or '').casefold().strip()
    if not t:return None
    for r in rules:
        d=r.get('data',r)
        if not d.get('enabled',True):continue
        mode=d.get('match','contains')
        for k in d.get('keywords',[]):
            k=str(k).casefold().strip()
            if not k:continue
            if mode=='exact' and t==k or mode=='startswith' and t.startswith(k) or mode=='contains' and re.search(r'(?<!\w)'+re.escape(k)+r'(?!\w)',t):return r
    return None
SUGGESTION_STATUS={'open':('🗳️ Offen zur Abstimmung',0xA855F7),'review':('🔎 In Prüfung',0xF59E0B),'accepted':('✅ Angenommen',0x22C55E),'rejected':('❌ Abgelehnt',0xEF4444),'implemented':('🚀 Umgesetzt',0x38BDF8)}
def suggestion_embed(s,up,down):
    label,color=SUGGESTION_STATUS.get(s.get('status','open'),SUGGESTION_STATUS['open'])
    total=up+down;ratio=round(up*100/total) if total else 0
    e=discord.Embed(title=f"💡 #{s['id']} · {s['title']}"[:256],description=str(s['content'])[:3500],color=color)
    e.add_field(name='Status',value=label,inline=True)
    e.add_field(name='Abstimmung',value=f'👍 **{up}**  ·  👎 **{down}**  ·  {ratio} % Zustimmung',inline=True)
    e.add_field(name='Eingereicht von',value=f"<@{s['user_id']}>",inline=True)
    if s.get('decision_reason'):e.add_field(name='Begründung des Teams',value=str(s['decision_reason'])[:1000],inline=False)
    e.set_footer(text='LiveryLab Vorschläge • Eine Stimme pro Mitglied')
    return e
def suggestion_view(sid,closed=False):
    v=discord.ui.View(timeout=None)
    v.add_item(discord.ui.Button(emoji='👍',label='Dafür',style=discord.ButtonStyle.success,custom_id=f'nova:sugg_vote:{sid}:1',disabled=closed))
    v.add_item(discord.ui.Button(emoji='👎',label='Dagegen',style=discord.ButtonStyle.danger,custom_id=f'nova:sugg_vote:{sid}:-1',disabled=closed))
    v.add_item(discord.ui.Button(emoji='🛠️',label='Team',style=discord.ButtonStyle.secondary,custom_id=f'nova:sugg_team:{sid}'))
    return v
def tempvoice_view():
    v=discord.ui.View(timeout=None)
    for op,emoji,label,row in (('lock','🔒','Sperren',0),('unlock','🔓','Öffnen',0),('hide','🙈','Verstecken',0),('unhide','👁️','Sichtbar',0),('limit','👥','Limit',1),('rename','✏️','Umbenennen',1),('kick','👢','Entfernen',1),('claim','👑','Übernehmen',1)):
        v.add_item(discord.ui.Button(emoji=emoji,label=label,style=discord.ButtonStyle.secondary,custom_id=f'nova:tv:{op}',row=row))
    return v
def module_panel(key,cfg,entries=()):
    """Standardpanel eines Moduls (Embed + persistente Komponenten)."""
    p=cfg.get('panel',{})
    e=discord.Embed(title=str(p.get('title') or key)[:256],description=str(p.get('description') or '')[:4000],color=color_int(p.get('color')))
    if https(p.get('image')):e.set_image(url=https(p['image']))
    e.set_footer(text='LiveryLab • Design • Liveries • Development')
    v=discord.ui.View(timeout=None)
    if key=='suggestions':
        v.add_item(discord.ui.Button(label=str(p.get('button_label') or 'Vorschlag einreichen')[:80],emoji=p.get('emoji') or None,style=discord.ButtonStyle.primary,custom_id='nova:suggest:new'))
    elif key=='faq':
        items=[r for r in entries if r['data'].get('enabled',True)][:25]
        if not items:raise ValueError('Mindestens einen FAQ-Eintrag anlegen')
        v.add_item(discord.ui.Select(custom_id='nova:faq_pick:0',placeholder=str(p.get('placeholder') or 'Frage auswählen …')[:150],options=[discord.SelectOption(label=str(r['data'].get('question') or r['name'])[:100],value=str(r['id']),emoji=r['data'].get('emoji') or None) for r in items]))
    elif key=='tempvoice':
        pass
    else:raise ValueError('Modul besitzt kein Standardpanel')
    return e,v

def rank_text(row,position,member_name):
    level,current,needed=xp_progress(row.get('xp',0))
    filled=max(0,min(10,current*10//max(1,needed)))
    return (f"## 🏆 {member_name}\n**Level {level}** · Rang **#{position}**\n"
            f"`{'█'*filled}{'░'*(10-filled)}` {current}/{needed} XP\n"
            f"Gesamt: **{row.get('xp',0)} XP** · {row.get('messages',0)} Nachrichten · {row.get('voice_minutes',0)} Sprachminuten")

class StudioModules:
    # ---------- Konfiguration ----------
    def modules_load(self,rows):
        self.module_rows={r['name']:r for r in rows if r['kind']=='module_settings'}
        self.modules={k:merged(k,self.module_rows.get(k,{}).get('data')) for k in DEFAULTS}
        for name,r in self.module_rows.items():
            if name not in self.modules:self.modules[name]=r['data']
        self.custom_commands=[r for r in rows if r['kind']=='custom_commands' and r['data'].get('enabled',True)]
        self.faq_entries=[r for r in rows if r['kind']=='faq']
        self.auto_reply_rules=[r for r in rows if r['kind']=='auto_replies' and r['data'].get('enabled',True)]
    def mod(self,key):
        return getattr(self,'modules',{}).get(key) or merged(key,{})
    def mod_on(self,key):return bool(self.mod(key).get('enabled'))
    async def modules_refresh(self):
        rows=await self.db.get('records','kind=in.(module_settings,custom_commands,faq,auto_replies)&order=name.asc&limit=1000')
        self.modules_load(rows or [])
    def modules_status(self):
        return {'message_content':self.intents.message_content,'automod':getattr(self,'_automod_status','nicht geprüft'),'tempvoice_active':len(getattr(self,'_tv_channels',set())),
                'enabled':sorted(k for k in DEFAULTS if self.mod_on(k)),'custom_commands':len(getattr(self,'custom_commands',[])),'faq':len(getattr(self,'faq_entries',[]))}
    async def module_save(self,key,patch):
        rows=await self.db.get('records',f'kind=eq.module_settings&name=eq.{key}&limit=1')
        if rows:
            r=rows[0]
            if not await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':{**r['data'],**patch}}):raise RuntimeError('Moduleinstellungen gleichzeitig geändert')
        else:await self.db.insert('records',{'kind':'module_settings','name':key,'data':{**DEFAULTS.get(key,{}),**patch}})
        await self.modules_refresh()

    # ---------- Nachrichten (XP, Prefix-Commands, Auto-Antworten, lokaler AutoMod) ----------
    async def modules_message(self,m):
        if not isinstance(m.author,discord.Member):return
        try:await self.xp_message(m)
        except Exception:log.exception('XP-Vergabe fehlgeschlagen')
        if not self.intents.message_content or not m.content:return
        try:
            if self.mod_on('custom_commands'):
                prefix=str(self.mod('custom_commands').get('prefix') or '!')[:5]
                if m.content.startswith(prefix):
                    name=m.content[len(prefix):].split(maxsplit=1)[0].casefold() if len(m.content)>len(prefix) else ''
                    cmd=self.find_command(name)
                    if cmd and self.command_allowed(cmd,m.author):
                        await m.channel.send(**self.command_message(cmd,m.author),allowed_mentions=discord.AllowedMentions(users=True,roles=False,everyone=False));return
            if self.mod_on('auto_replies'):
                rule=match_reply(m.content,getattr(self,'auto_reply_rules',[]))
                if rule:
                    d=rule['data'];chs=list(map(str,d.get('channel_ids',[])))
                    if chs and str(m.channel.id) not in chs:return
                    key=f"ar:{rule['id']}:{m.channel.id}";now=asyncio.get_running_loop().time()
                    cd=getattr(self,'_ar_cd',{})
                    if now<cd.get(key,0):return
                    cd[key]=now+max(5,int(d.get('cooldown',30)));self._ar_cd=cd
                    await m.reply(fill(d.get('response',''),self.member_values(m.author))[:2000],mention_author=False,allowed_mentions=discord.AllowedMentions.none())
        except discord.HTTPException:log.exception('Automatische Antwort fehlgeschlagen')
    def member_values(self,member):
        return {'user':member.mention,'username':member.name,'displayname':member.display_name,'server':member.guild.name,'membercount':member.guild.member_count}

    # ---------- Level & XP ----------
    async def xp_message(self,m):
        cfg=self.mod('levels')
        if not cfg.get('enabled'):return
        if str(m.channel.id) in map(str,cfg.get('ignored_channel_ids',[])) or any(str(r.id) in map(str,cfg.get('ignored_role_ids',[])) for r in m.author.roles):return
        now=asyncio.get_running_loop().time();cd=self.__dict__.setdefault('_xp_cd',{})
        if now<cd.get(m.author.id,0):return
        cd[m.author.id]=now+max(5,min(3600,int(cfg.get('cooldown',60))))
        if len(cd)>5000:self._xp_cd={k:v for k,v in cd.items() if v>now}
        await self.xp_award(m.author,roll_xp(cfg),messages=1,channel=m.channel)
    async def xp_award(self,member,amount,messages=0,voice=0,channel=None,set_to=None):
        async with self.locks.setdefault(f'xp:{member.id}',asyncio.Lock()):
            rows=await self.db.get('member_xp',f'user_id=eq.{member.id}&limit=1')
            row=rows[0] if rows else {'user_id':str(member.id),'xp':0,'level':0,'messages':0,'voice_minutes':0}
            before=int(row.get('level',0))
            xp=max(0,int(set_to) if set_to is not None else int(row['xp'])+int(amount))
            level=level_for_xp(xp)
            data={'user_id':str(member.id),'xp':xp,'level':level,'messages':int(row.get('messages',0))+messages,'voice_minutes':int(row.get('voice_minutes',0))+voice,'display_name':member.display_name[:100],'updated_at':datetime.now(timezone.utc).isoformat()}
            if messages:data['last_message_at']=data['updated_at']
            await self.db.insert('member_xp',data,True)
        if level!=before:await self.level_changed(member,before,level,channel)
        return data
    async def level_changed(self,member,before,level,channel=None):
        cfg=self.mod('levels');g=member.guild
        wanted=level_roles_for(level,cfg.get('level_roles'))
        if not cfg.get('stack_roles',True):wanted=wanted[-1:]
        managed={str(r.get('role_id')) for r in cfg.get('level_roles',[])}
        protected=self.config.get('security',{}).get('protected_roles',[])
        try:
            add=[g.get_role(int(r)) for r in wanted if int(r) not in {x.id for x in member.roles}]
            remove=[r for r in member.roles if str(r.id) in managed and str(r.id) not in wanted]
            add=[r for r in add if safe_role(r,g,protected)];remove=[r for r in remove if safe_role(r,g,protected)]
            if add:await member.add_roles(*add,reason='LiveryLab Level-Rolle')
            if remove:await member.remove_roles(*remove,reason='LiveryLab Level-Rolle')
        except discord.HTTPException:log.exception('Level-Rolle konnte nicht vergeben werden')
        if level<=before:return
        text=fill(cfg.get('levelup_message'),{**self.member_values(member),'level':level})[:1900]
        try:
            target=await self.channel(cfg['levelup_channel_id']) if cfg.get('levelup_channel_id') else channel
            if target:await target.send(text,allowed_mentions=discord.AllowedMentions(users=[member]))
            if cfg.get('levelup_dm'):await member.send(text)
        except Exception:log.warning('Level-Up-Nachricht nicht zustellbar')
    async def xp_rank(self,member):
        rows=await self.db.get('member_xp',f'user_id=eq.{member.id}&limit=1')
        if not rows:return None,0
        higher=await self.db.get('member_xp',f"xp=gt.{int(rows[0]['xp'])}&select=user_id&limit=10000")
        return rows[0],len(higher or [])+1

    # ---------- Sprachkanäle: XP + TempVoice ----------
    async def on_voice_state_update(self,member,before,after):
        if member.guild.id!=self.guild_id or member.bot:return
        try:await self.voice_xp(member,before,after)
        except Exception:log.exception('Sprach-XP fehlgeschlagen')
        try:await self.tempvoice_update(member,before,after)
        except Exception:log.exception('TempVoice fehlgeschlagen')
    async def voice_xp(self,member,before,after):
        joined=self.__dict__.setdefault('_voice_join',{})
        now=datetime.now(timezone.utc)
        if after.channel and not before.channel:joined[member.id]=now;return
        if before.channel and not after.channel and member.id in joined:
            minutes=int((now-joined.pop(member.id)).total_seconds()//60)
            cfg=self.mod('levels')
            if minutes>=1 and cfg.get('enabled') and cfg.get('voice_xp'):
                minutes=min(minutes,600)
                await self.xp_award(member,minutes*max(0,min(50,int(cfg.get('voice_xp_per_minute',4)))),voice=minutes)
    async def tempvoice_update(self,member,before,after):
        cfg=self.mod('tempvoice')
        tv=self.__dict__.setdefault('_tv_channels',set())
        if before.channel and before.channel.id in tv and not before.channel.voice_states:
            await self.tempvoice_delete(before.channel)
        if not cfg.get('enabled') or not after.channel or str(after.channel.id)!=str(cfg.get('create_channel_id')):return
        async with self.locks.setdefault(f'tv:create:{member.id}',asyncio.Lock()):
            existing=await self.db.get('temp_voice_channels',f'owner_id=eq.{member.id}&limit=1')
            g=member.guild
            if existing:
                c=g.get_channel(int(existing[0]['channel_id']))
                if c:await member.move_to(c,reason='LiveryLab TempVoice');return
                await self.db.request('DELETE',f"/rest/v1/temp_voice_channels?channel_id=eq.{existing[0]['channel_id']}")
            category=g.get_channel(int(cfg['category_id'])) if str(cfg.get('category_id') or '').isdigit() else after.channel.category
            name=fill(cfg.get('name_template') or '🔊 {displayname}',self.member_values(member))[:100] or 'Sprachkanal'
            ow=dict(category.overwrites) if category else {}
            ow[member]=discord.PermissionOverwrite(view_channel=True,connect=True,speak=True,move_members=True,mute_members=True,manage_channels=True)
            ow[g.me]=discord.PermissionOverwrite(view_channel=True,connect=True,manage_channels=True,move_members=True,manage_permissions=True)
            c=await g.create_voice_channel(name,category=category,overwrites=ow,user_limit=max(0,min(99,int(cfg.get('default_limit',0)))),reason='LiveryLab TempVoice')
            tv.add(c.id)
            await self.db.insert('temp_voice_channels',{'channel_id':str(c.id),'owner_id':str(member.id),'name':name,'user_limit':c.user_limit})
            try:await member.move_to(c,reason='LiveryLab TempVoice')
            except discord.HTTPException:
                await self.tempvoice_delete(c);return
            if cfg.get('control_panel',True):
                try:await c.send(embed=discord.Embed(title='🎛️ Dein Sprachkanal',description=f'{member.mention} verwaltet diesen Kanal. Nutze die Buttons unten. Der Kanal wird automatisch gelöscht, sobald er leer ist.',color=0xA855F7),view=tempvoice_view(),allowed_mentions=discord.AllowedMentions.none())
                except discord.HTTPException:log.warning('TempVoice-Steuerung nicht sendbar')
    async def tempvoice_delete(self,channel):
        self.__dict__.setdefault('_tv_channels',set()).discard(channel.id)
        try:await channel.delete(reason='LiveryLab TempVoice leer')
        except discord.NotFound:pass
        await self.db.request('DELETE',f'/rest/v1/temp_voice_channels?channel_id=eq.{channel.id}')
    async def tempvoice_cleanup(self):
        """Nach Neustart: leere oder gelöschte TempVoice-Kanäle aufräumen."""
        rows=await self.db.get('temp_voice_channels','select=channel_id&limit=500') or []
        g=self.guild();tv=self.__dict__.setdefault('_tv_channels',set())
        for r in rows:
            c=g.get_channel(int(r['channel_id']))
            if not c:await self.db.request('DELETE',f"/rest/v1/temp_voice_channels?channel_id=eq.{r['channel_id']}");tv.discard(int(r['channel_id']));continue
            tv.add(c.id)
            if not c.voice_states:await self.tempvoice_delete(c)
    async def tempvoice_button(self,i,op):
        rows=await self.db.get('temp_voice_channels',f'channel_id=eq.{i.channel_id}&limit=1')
        if not rows:raise ValueError('Kein TempVoice-Kanal')
        row=rows[0];c=i.channel
        owner=str(i.user.id)==row['owner_id'] or await self.team(i.user)
        if op=='claim':
            if any(str(uid)==row['owner_id'] for uid in c.voice_states):raise ValueError('Der Besitzer ist noch im Kanal')
            if i.user.id not in c.voice_states:raise ValueError('Du musst im Kanal sein')
            await c.set_permissions(i.user,view_channel=True,connect=True,move_members=True,manage_channels=True,mute_members=True)
            await self.db.patch('temp_voice_channels',f'channel_id=eq.{c.id}',{'owner_id':str(i.user.id)})
            await i.response.send_message('👑 Du verwaltest jetzt diesen Kanal.',ephemeral=True);return
        if not owner:raise ValueError('Nur der Besitzer dieses Kanals')
        everyone=c.guild.default_role
        if op in ('lock','unlock'):
            ow=c.overwrites_for(everyone);ow.connect=False if op=='lock' else None
            await c.set_permissions(everyone,overwrite=ow,reason='LiveryLab TempVoice')
            await self.db.patch('temp_voice_channels',f'channel_id=eq.{c.id}',{'locked':op=='lock'})
            await i.response.send_message('🔒 Gesperrt.' if op=='lock' else '🔓 Geöffnet.',ephemeral=True);return
        if op in ('hide','unhide'):
            ow=c.overwrites_for(everyone);ow.view_channel=False if op=='hide' else None
            await c.set_permissions(everyone,overwrite=ow,reason='LiveryLab TempVoice')
            await self.db.patch('temp_voice_channels',f'channel_id=eq.{c.id}',{'hidden':op=='hide'})
            await i.response.send_message('🙈 Versteckt.' if op=='hide' else '👁️ Sichtbar.',ephemeral=True);return
        if op in ('limit','rename'):
            modal=discord.ui.Modal(title='Sprachkanal anpassen',timeout=300)
            field=discord.ui.TextInput(label='Limit (0–99, 0 = unbegrenzt)' if op=='limit' else 'Neuer Name',max_length=2 if op=='limit' else 100,default=str(c.user_limit) if op=='limit' else c.name)
            modal.add_item(field)
            async def submit(j):
                try:
                    if op=='limit':
                        if not field.value.isdigit() or int(field.value)>99:raise ValueError('Bitte 0–99 eingeben')
                        await c.edit(user_limit=int(field.value),reason='LiveryLab TempVoice');await self.db.patch('temp_voice_channels',f'channel_id=eq.{c.id}',{'user_limit':int(field.value)})
                    else:
                        name=field.value.strip()[:100]
                        if not name:raise ValueError('Name fehlt')
                        await c.edit(name=name,reason='LiveryLab TempVoice');await self.db.patch('temp_voice_channels',f'channel_id=eq.{c.id}',{'name':name})
                    await j.response.send_message('✅ Gespeichert.',ephemeral=True)
                except Exception as e:await j.response.send_message(str(e)[:300],ephemeral=True)
            modal.on_submit=submit
            await i.response.send_modal(modal);return
        if op=='kick':
            others=[uid for uid in c.voice_states if uid!=i.user.id][:25]
            if not others:raise ValueError('Niemand zum Entfernen im Kanal')
            options=[]
            for uid in others:
                m=c.guild.get_member(uid) or await c.guild.fetch_member(uid)
                options.append(discord.SelectOption(label=m.display_name[:100],value=str(uid)))
            view=discord.ui.View(timeout=120);sel=discord.ui.Select(placeholder='Mitglied auswählen',options=options);view.add_item(sel)
            async def picked(j):
                m=await c.guild.fetch_member(int(sel.values[0]))
                if m.voice and m.voice.channel and m.voice.channel.id==c.id:await m.move_to(None,reason='LiveryLab TempVoice')
                await c.set_permissions(m,connect=False)
                await j.response.edit_message(content=f'👢 {m.display_name} entfernt.',view=None)
            sel.callback=picked
            await i.response.send_message('Wen möchtest du entfernen?',view=view,ephemeral=True);return
        raise ValueError('Unbekannte Aktion')

    # ---------- Vorschläge ----------
    async def suggestion_counts(self,sid):
        votes=await self.db.get('suggestion_votes',f'suggestion_id=eq.{int(sid)}&select=vote&limit=10000') or []
        return sum(1 for v in votes if v['vote']==1),sum(1 for v in votes if v['vote']==-1)
    async def suggestion_refresh(self,s):
        if not s.get('channel_id') or not s.get('message_id'):return
        up,down=await self.suggestion_counts(s['id'])
        c=await self.channel(s['channel_id']);m=await c.fetch_message(int(s['message_id']))
        if m.author.id!=self.user.id:raise ValueError('Fremde Nachricht')
        await m.edit(embed=suggestion_embed(s,up,down),view=suggestion_view(s['id'],s['status'] in ('rejected','implemented')))
    async def suggestion_new(self,i):
        cfg=self.mod('suggestions')
        if not cfg.get('enabled') or not cfg.get('channel_id'):raise ValueError('Vorschläge sind momentan deaktiviert')
        modal=discord.ui.Modal(title='Neuer Vorschlag',timeout=600)
        title=discord.ui.TextInput(label='Titel',max_length=100);body=discord.ui.TextInput(label='Beschreibung',style=discord.TextStyle.paragraph,max_length=1500)
        modal.add_item(title);modal.add_item(body)
        async def submit(j):
            await j.response.defer(ephemeral=True)
            try:
                rows=await self.db.insert('suggestions',{'user_id':str(j.user.id),'title':discord.utils.escape_mentions(title.value.strip())[:100],'content':discord.utils.escape_mentions(body.value.strip())[:1500]})
                s=rows[0];c=await self.channel(cfg['channel_id'])
                m=await c.send(embed=suggestion_embed(s,0,0),view=suggestion_view(s['id']),allowed_mentions=discord.AllowedMentions.none())
                await self.db.patch('suggestions',f"id=eq.{s['id']}",{'channel_id':str(c.id),'message_id':str(m.id)})
                if cfg.get('create_thread',True):
                    try:await m.create_thread(name=f"Diskussion #{s['id']}"[:100],auto_archive_duration=10080)
                    except discord.HTTPException:pass
                await self.event_log('Vorschlag eingereicht',{'user_id':str(j.user.id),'target_id':str(s['id'])})
                await j.followup.send(f'✅ Vorschlag #{s["id"]} wurde in {c.mention} veröffentlicht.',ephemeral=True)
            except Exception as e:
                log.exception('Vorschlag fehlgeschlagen');await j.followup.send(str(e)[:300],ephemeral=True)
        modal.on_submit=submit
        await i.response.send_modal(modal)
    async def suggestion_vote(self,i,target):
        sid,_,vote=target.partition(':');vote=int(vote)
        if vote not in (1,-1):raise ValueError('Ungültige Stimme')
        await i.response.defer(ephemeral=True)
        async with self.locks.setdefault(f'sugg:{int(sid)}',asyncio.Lock()):
            rows=await self.db.get('suggestions',f'id=eq.{int(sid)}&limit=1')
            if not rows:raise ValueError('Vorschlag nicht gefunden')
            s=rows[0]
            if s['status'] in ('rejected','implemented'):raise ValueError('Abstimmung beendet')
            mine=await self.db.get('suggestion_votes',f'suggestion_id=eq.{s["id"]}&user_id=eq.{i.user.id}&limit=1')
            if mine and int(mine[0]['vote'])==vote:
                await self.db.request('DELETE',f'/rest/v1/suggestion_votes?suggestion_id=eq.{s["id"]}&user_id=eq.{i.user.id}');msg='Stimme zurückgezogen.'
            else:
                await self.db.insert('suggestion_votes',{'suggestion_id':s['id'],'user_id':str(i.user.id),'vote':vote},True);msg='Stimme gespeichert.'
            up,down=await self.suggestion_counts(s['id'])
            if i.message:await i.message.edit(embed=suggestion_embed(s,up,down))
        await i.followup.send(msg,ephemeral=True)
    async def suggestion_is_team(self,member):
        ids=set(map(str,self.mod('suggestions').get('team_role_ids',[])))
        return await self.team(member) or any(str(r.id) in ids for r in member.roles)
    async def suggestion_team(self,i,sid):
        if not await self.suggestion_is_team(i.user):raise ValueError('Nur für das Team')
        view=discord.ui.View(timeout=300)
        sel=discord.ui.Select(placeholder='Entscheidung wählen',options=[discord.SelectOption(label=label,value=key) for key,(label,_) in SUGGESTION_STATUS.items()])
        view.add_item(sel)
        async def picked(j):
            status=sel.values[0]
            modal=discord.ui.Modal(title='Teamentscheidung',timeout=300);reason=discord.ui.TextInput(label='Begründung (optional)',style=discord.TextStyle.paragraph,required=False,max_length=500)
            modal.add_item(reason)
            async def submit(k):
                await k.response.defer(ephemeral=True)
                try:await k.followup.send(await self.suggestion_decide(int(sid),status,reason.value,k.user.id),ephemeral=True)
                except Exception as e:await k.followup.send(str(e)[:300],ephemeral=True)
            modal.on_submit=submit;await j.response.send_modal(modal)
        sel.callback=picked
        await i.response.send_message('Teamentscheidung für Vorschlag #'+str(int(sid)),view=view,ephemeral=True)
    async def suggestion_decide(self,sid,status,reason,actor):
        if status not in SUGGESTION_STATUS:raise ValueError('Unbekannter Status')
        async with self.locks.setdefault(f'sugg:{sid}',asyncio.Lock()):
            rows=await self.db.patch('suggestions',f'id=eq.{int(sid)}',{'status':status,'decision_reason':str(reason or '').strip()[:500] or None,'decided_by':str(actor),'decided_at':datetime.now(timezone.utc).isoformat()})
            if not rows:raise ValueError('Vorschlag nicht gefunden')
            s=rows[0]
            await self.suggestion_refresh(s)
        await self.event_log('Vorschlag entschieden',{'actor_id':str(actor),'target_id':str(sid),'decision':status})
        if self.mod('suggestions').get('dm_author',True) and status!='open':
            try:
                u=await self.fetch_user(int(s['user_id']))
                await u.send(f"💡 Dein Vorschlag **#{s['id']} · {s['title']}** wurde vom LiveryLab-Team aktualisiert: **{SUGGESTION_STATUS[status][0]}**"+(f"\nBegründung: {s['decision_reason']}" if s.get('decision_reason') else ''))
            except discord.HTTPException:pass
        return f'Vorschlag #{sid}: {SUGGESTION_STATUS[status][0]}'

    # ---------- Custom Commands & FAQ ----------
    def find_command(self,name):
        name=str(name or '').casefold().strip()
        return next((c for c in getattr(self,'custom_commands',[]) if str(c['data'].get('trigger') or c['name']).casefold()==name),None)
    def command_allowed(self,cmd,member):
        roles=set(map(str,cmd['data'].get('allowed_role_ids',[])))
        return not roles or any(str(r.id) in roles for r in member.roles)
    def command_message(self,cmd,member):
        d=cmd['data'];text=fill(d.get('response',''),self.member_values(member))
        if d.get('embed'):
            e=discord.Embed(title=fill(d.get('title',''),self.member_values(member))[:256] or None,description=text[:4000],color=color_int(d.get('color')))
            if https(d.get('image')):e.set_image(url=https(d['image']))
            return {'embed':e}
        return {'content':text[:2000] or '—'}
    async def faq_answer(self,i,rid):
        r=next((x for x in getattr(self,'faq_entries',[]) if str(x['id'])==str(rid)),None)
        if not r or not self.mod_on('faq'):raise ValueError('FAQ-Eintrag nicht verfügbar')
        e=discord.Embed(title=('❓ '+str(r['data'].get('question') or r['name']))[:256],description=str(r['data'].get('answer',''))[:4000],color=color_int(self.mod('faq').get('panel',{}).get('color'),0xEC4899))
        await i.response.send_message(embed=e,ephemeral=True)

    # ---------- Native AutoMod-Regeln ----------
    async def automod_sync(self,force=False):
        cfg=self.mod('automod');specs=automod_specs(cfg)
        key=repr((sorted(specs.items(),key=lambda x:x[0]),cfg.get('timeout_minutes'),cfg.get('alert_channel_id'),cfg.get('exempt_role_ids'),cfg.get('exempt_channel_ids')))
        if not force and key==getattr(self,'_automod_key',None):return
        g=self.guild()
        if not g.me.guild_permissions.manage_guild:self._automod_status='Bot benötigt „Server verwalten“';return
        rules=await g.fetch_automod_rules()
        ours={r.name:r for r in rules if r.name.startswith('LiveryLab · ')}
        exempt_roles=[discord.Object(snowflake(x)) for x in cfg.get('exempt_role_ids',[])][:20]
        exempt_channels=[discord.Object(snowflake(x)) for x in cfg.get('exempt_channel_ids',[])][:50]
        for name,rule in ours.items():
            if name not in specs:await rule.delete(reason='LiveryLab AutoMod deaktiviert')
        for name,s in specs.items():
            actions=[discord.AutoModRuleAction(custom_message='Diese Nachricht verstößt gegen die LiveryLab-Regeln.')]
            if cfg.get('alert_channel_id'):actions.append(discord.AutoModRuleAction(channel_id=snowflake(cfg['alert_channel_id'])))
            minutes=int(cfg.get('timeout_minutes') or 0)
            if minutes>0 and s['type'] in ('keyword','mention'):actions.append(discord.AutoModRuleAction(duration=timedelta(minutes=min(40320,minutes))))
            if s['type']=='keyword':trigger=discord.AutoModTrigger(type=discord.AutoModRuleTriggerType.keyword,keyword_filter=s['keywords'],regex_patterns=s['regex'])
            elif s['type']=='preset':trigger=discord.AutoModTrigger(type=discord.AutoModRuleTriggerType.keyword_preset,presets=discord.AutoModPresets(profanity=True,sexual_content=True,slurs=True))
            elif s['type']=='spam':trigger=discord.AutoModTrigger(type=discord.AutoModRuleTriggerType.spam)
            else:trigger=discord.AutoModTrigger(type=discord.AutoModRuleTriggerType.mention_spam,mention_limit=s['limit'])
            if name in ours:await ours[name].edit(trigger=trigger,actions=actions,enabled=True,exempt_roles=exempt_roles,exempt_channels=exempt_channels,reason='LiveryLab AutoMod')
            else:await g.create_automod_rule(name=name,event_type=discord.AutoModRuleEventType.message_send,trigger=trigger,actions=actions,enabled=True,exempt_roles=exempt_roles,exempt_channels=exempt_channels,reason='LiveryLab AutoMod')
        self._automod_key=key;self._automod_status='aktiv: '+', '.join(specs) if specs else 'aus'
    async def on_automod_action(self,execution):
        if execution.guild_id!=self.guild_id:return
        try:
            if execution.action.type==discord.AutoModRuleActionType.block_message:
                await self.event_log('Nachricht gefiltert',{'user_id':str(execution.user_id),'channel_id':str(execution.channel_id) if execution.channel_id else None,'type':'AutoMod'})
        except Exception:log.exception('AutoMod-Log fehlgeschlagen')

    # ---------- Moderation ----------
    async def mod_case(self,user_id,moderator_id,action,reason='',minutes=None):
        rows=await self.db.insert('mod_cases',{'user_id':str(user_id),'moderator_id':str(moderator_id),'action':action,'reason':str(reason or '')[:512],'duration_minutes':minutes})
        return rows[0]['id'] if rows else None
    def mod_target_ok(self,moderator,target):
        g=target.guild;protected=set(map(str,self.config.get('security',{}).get('protected_roles',[])))
        if target.bot or target.id in (self.owner_id,g.owner_id) or (hasattr(self,'access_level_for') and self.access_level_for(target)=='owner') or any(str(r.id) in protected for r in target.roles):raise ValueError('Geschütztes Mitglied')
        if target.top_role>=g.me.top_role:raise ValueError('Rolle des Mitglieds liegt über dem Bot')
        if moderator.id!=g.owner_id and target.top_role>=moderator.top_role:raise ValueError('Du kannst niemanden mit gleicher oder höherer Rolle moderieren')
    async def moderate_member(self,i,action,target,reason,minutes=None):
        perm={'warn':'moderate_members','timeout':'moderate_members','kick':'kick_members','ban':'ban_members'}[action]
        if not getattr(i.user.guild_permissions,perm):raise ValueError('Fehlende Berechtigung: '+perm)
        self.mod_target_ok(i.user,target)
        reason=(reason or 'Keine Begründung').strip()[:512];cfg=self.mod('moderation')
        if cfg.get('dm_on_action',True):
            try:await target.send(f"⚖️ **{ {'warn':'Verwarnung','timeout':'Timeout','kick':'Kick','ban':'Bann'}[action] }** auf {i.guild.name}"+(f' ({minutes} Min.)' if minutes else '')+f'\nGrund: {reason}')
            except discord.HTTPException:pass
        if action=='timeout':await target.timeout(timedelta(minutes=max(1,min(40320,int(minutes or 10)))),reason=reason)
        elif action=='kick':await target.kick(reason=reason)
        elif action=='ban':await target.ban(reason=reason,delete_message_seconds=0)
        case=await self.mod_case(target.id,i.user.id,action,reason,minutes)
        await self.event_log('Moderation · '+{'warn':'Verwarnung','timeout':'Timeout','kick':'Kick','ban':'Bann'}[action],{'user_id':str(target.id),'actor_id':str(i.user.id),'type':action,'target_id':str(case)})
        extra=''
        if action=='warn':
            warns=await self.db.get('mod_cases',f'user_id=eq.{target.id}&action=eq.warn&active=is.true&select=id&limit=1000') or []
            for step in sorted(cfg.get('warn_escalation',[]),key=lambda s:-int(s.get('count',0))):
                if int(step.get('count',0))>0 and len(warns)==int(step['count']):
                    m=max(1,min(40320,int(step.get('minutes',60))))
                    await target.timeout(timedelta(minutes=m),reason=f'{len(warns)} Verwarnungen')
                    await self.mod_case(target.id,self.user.id,'timeout',f'Automatisch nach {len(warns)} Verwarnungen',m)
                    extra=f' · automatischer Timeout {m} Min.';break
        return f'Fall #{case}: {action} für {target.mention}{extra}'

    # ---------- Panels & Dashboard-Aktionen ----------
    async def module_publish_panel(self,key):
        if key not in ('suggestions','faq'):raise ValueError('Modul ohne eigenes Standardpanel – Panel über „Panels“ veröffentlichen')
        r=(await self.db.get('records',f'kind=eq.module_settings&name=eq.{key}&limit=1') or [None])[0]
        if not r:raise ValueError('Bitte Moduleinstellungen zuerst speichern')
        cfg=merged(key,r['data'])
        if not cfg.get('enabled'):raise ValueError('Modul ist deaktiviert')
        p=cfg['panel']
        if not p.get('channel_id'):raise ValueError('Panel-Kanal fehlt')
        await self.modules_refresh()
        embed,view=module_panel(key,cfg,getattr(self,'faq_entries',[]))
        c=await self.channel(p['channel_id']);sent=None
        if p.get('message_id') and str(p.get('message_channel_id'))==str(c.id):
            try:
                old=await c.fetch_message(int(p['message_id']))
                if old.author.id==self.user.id:sent=await old.edit(embed=embed,view=view)
            except discord.NotFound:sent=None
        if not sent:sent=await c.send(embed=embed,view=view,allowed_mentions=discord.AllowedMentions.none())
        if not await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':{**r['data'],'panel':{**r['data'].get('panel',{}),'message_id':str(sent.id),'message_channel_id':str(c.id)}}}):
            raise ValueError(f'Panel {sent.id} gesendet, Einstellungen gleichzeitig geändert – erneut speichern')
        await self.modules_refresh()
        return f'Panel {key} aktualisiert ({sent.id})'
    async def modules_execute(self,act,p,actor):
        if act=='module_publish':
            key=str(p.get('module',''))
            if key=='giveaway':return await self.dashboard_giveaway(p,actor)
            return await self.module_publish_panel(key)
        if act=='module_sync':
            await self.modules_refresh();key=p.get('module')
            if key=='automod':await self.automod_sync(force=True);return self._automod_status
            if key=='teamlist' and hasattr(self,'team_dirty'):self.team_dirty();return 'Teamliste wird aktualisiert'
            if key=='tempvoice':await self.tempvoice_cleanup();return 'TempVoice bereinigt'
            if key=='commands':await self.tree.sync(guild=discord.Object(self.guild_id));return 'Befehle synchronisiert'
            return 'Einstellungen übernommen'
        if act=='suggestion_decide':return await self.suggestion_decide(int(p['id']),str(p['status']),p.get('reason',''),'dashboard:'+str(actor))
        if act=='xp_adjust':
            m=await self.guild().fetch_member(snowflake(p['user_id']))
            if p.get('set') is not None:d=await self.xp_award(m,0,set_to=max(0,min(10**9,int(p['set']))))
            else:d=await self.xp_award(m,max(-10**7,min(10**7,int(p.get('amount',0)))))
            return f"{m.display_name}: {d['xp']} XP · Level {d['level']}"
        if act=='tempvoice_close':
            c=await self.channel(p['channel_id'])
            if not await self.db.get('temp_voice_channels',f'channel_id=eq.{c.id}&limit=1'):raise ValueError('Kein TempVoice-Kanal')
            await self.tempvoice_delete(c);return 'Kanal gelöscht'
        if act=='automod_sync':await self.modules_refresh();await self.automod_sync(force=True);return self._automod_status
        if act=='store_update':return await self.dashboard_store_update(p,actor)
        if act=='coupon_create':return await self.dashboard_coupon(p,actor)
        if act=='developer_status':return await self.dashboard_developer_status(p)
        return None
    async def dashboard_store_update(self,p,actor):
        from studio_store import store_config
        from studio_launch import SETTINGS
        from studio_pricing import euros,cents
        from studio_shop import PRODUCTS
        async with self.locks.setdefault('store:admission',asyncio.Lock()):
            r=await self.record(SETTINGS);cfg=store_config(r['data'])
            if 'state' in p:
                if p['state'] not in ('open','paused','closed'):raise ValueError('Status: open, paused oder closed')
                cfg['state']=p['state']
            for key,lo,hi in (('capacity',1,100),('payment_days',1,60),('support_days',0,365)):
                if p.get(key) is not None:
                    v=int(p[key])
                    if not lo<=v<=hi:raise ValueError(f'{key}: {lo}–{hi}')
                    cfg[key]=v
            if 'prices' in p:
                prices={}
                for k,v in (p.get('prices') or {}).items():
                    prod,_,pack=k.partition(':')
                    if prod not in PRODUCTS or pack not in ('small','large'):raise ValueError('Ungültiger Preis-Schlüssel '+k)
                    v=str(v).strip()
                    if not v:continue
                    prices[k]=euros(cents(v.replace('€','').strip())) if re.fullmatch(r'\d{1,5}(?:[.,]\d{1,2})?\s*€?',v) else v[:40]
                cfg['prices']=prices
            if 'disabled' in p:
                bad=[x for x in p['disabled'] if x not in (*PRODUCTS,'custom')]
                if bad:raise ValueError('Unbekanntes Produkt')
                cfg['disabled']=sorted(set(p['disabled']))
            if 'products' in p:
                out={}
                for key,o in (p.get('products') or {}).items():
                    if key not in PRODUCTS or not isinstance(o,dict):continue
                    clean={k:str(o.get(k) or '').strip()[:lim] for k,lim in (('title',80),('description',600),('delivery',80),('support',80)) if str(o.get(k) or '').strip()}
                    if https(o.get('image')):clean['image']=https(o['image'])
                    packs={}
                    for pk,po in (o.get('packages') or {}).items():
                        if pk in ('small','large') and isinstance(po,dict) and str(po.get('description') or '').strip():packs[pk]={'description':str(po['description']).strip()[:300]}
                    if packs:clean['packages']=packs
                    if clean:out[key]=clean
                cfg['products']=out
            if 'return_discount' in p:
                v=int(p['return_discount'] or 0)
                if not 0<=v<=50:raise ValueError('Stammkundenrabatt 0–50 %')
                cfg['return_discount']=v
            if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**r['data'],'store_v1':cfg}}):raise ValueError('Store gleichzeitig geändert')
        await self.refresh()
        await self.event_log('Store · Einstellungen geändert',{'actor':str(actor),'state':cfg['state']})
        return f"Store: {cfg['state']} · Plätze {cfg['capacity']}"
    async def dashboard_coupon(self,p,actor):
        from studio_store_marketing import COUPON,record_key
        g=self.guild();member=await g.fetch_member(snowflake(p['user_id']))
        percent=int(p.get('percent',0));days=int(p.get('days',30))
        if member.bot or not 1<=percent<=90 or not 1<=days<=365:raise ValueError('Rabatt 1–90 %, Gültigkeit 1–365 Tage')
        code='NOVA-R-'+secrets.token_hex(8).upper()
        expires=(datetime.now(timezone.utc)+timedelta(days=days)).isoformat()
        await self.db.insert('records',{'id':record_key(COUPON,code),'kind':'modules','name':'Persönlicher Rabattcode','data':{'type':COUPON,'code':code,'user_id':str(member.id),'discount':percent,'expires_at':expires,'state':'available','created_by':'dashboard:'+str(actor)}})
        await self.event_log('Gutschein erstellt',{'actor':str(actor),'user_id':str(member.id)})
        try:
            await member.send(f'🎁 Dein persönlicher LiveryLab-Rabatt: **{percent} %**. Code: `{code}` · gültig bis {expires[:10]}. In einem offenen Bestellticket mit /coupon use einlösen. Einmalig nutzbar, nicht kombinierbar.')
            return 'Code erstellt und per DM gesendet'
        except discord.HTTPException:return 'Code erstellt; DM nicht zustellbar – Code im Dashboard sichtbar'
    async def dashboard_developer_status(self,p):
        rows=await self.db.get('tickets',f"id=eq.{int(p['ticket_id'])}&limit=1")
        if not rows:raise ValueError('Auftrag nicht gefunden')
        t=rows[0];o=dict((t.get('metadata') or {}).get('shop_order') or {})
        if not o:raise ValueError('Kein Shop-Auftrag')
        if t['status'] not in ('open','claimed'):raise ValueError('Auftrag ist nicht mehr aktiv')
        internal=dict(o.get('internal') or {})
        if 'priority' in p:
            if p['priority'] not in ('low','normal','high','urgent'):raise ValueError('Ungültige Priorität')
            internal['priority']=p['priority']
        if 'deadline' in p:
            v=str(p['deadline'] or '')
            if v and not re.fullmatch(r'\d{4}-\d{2}-\d{2}',v):raise ValueError('Deadline: JJJJ-MM-TT')
            internal['deadline']=v
        if 'checklist' in p:internal['checklist']=[{'text':str(x.get('text',''))[:120],'done':bool(x.get('done'))} for x in (p['checklist'] or [])[:30] if str(x.get('text','')).strip()]
        if 'note' in p and str(p['note']).strip():internal['notes']=([*internal.get('notes',[]),{'text':str(p['note'])[:500],'at':datetime.now(timezone.utc).isoformat()}])[-30:]
        if 'phase' in p:
            from studio_store import PHASES
            if p['phase'] not in PHASES:raise ValueError('Ungültige Phase')
            if p['phase']=='ready':raise ValueError('Fertigmeldung bitte im Bestellticket (Bestätigung durch Developer)')
            o['phase']=p['phase']
        o['internal']=internal
        await self.order_update(t,o)
        await self.event_log('Bestellung · Entwicklerstatus',{'ticket_id':t['id'],'status':o.get('phase')})
        return 'Auftrag aktualisiert'
    async def dashboard_giveaway(self,p,actor):
        from studio_giveaways import GIVEAWAY,PRIZES,parse_start,clean,color_value,https_url
        g=self.guild();c=await self.campaign_channel(str(p['channel_id']))
        prize=str(p.get('prize'));winners=int(p.get('winners',1));minutes=int(p.get('minutes',1440))
        if prize not in PRIZES or not 1<=winners<=20 or not 1<=minutes<=43200:raise ValueError('Gewinn aus dem Shop, 1–20 Gewinner, Laufzeit 1 Minute bis 30 Tage')
        begin=parse_start(str(p.get('start') or 'jetzt'))
        role=None
        if p.get('required_role'):
            role=g.get_role(snowflake(p['required_role']))
            if not role or role.is_default() or role.managed:raise ValueError('Bitte eine normale Teilnehmerrolle auswählen')
        d={'type':GIVEAWAY,'state':'scheduled','title':clean(str(p.get('title','')),120),'description':clean(str(p.get('description','')),1500,False),'prize':prize,'channel_id':str(c.id),'start_at':begin.isoformat(),'end_at':(begin+timedelta(minutes=minutes)).isoformat(),'winner_count':winners,'entry_label':clean(str(p.get('button') or 'Teilnehmen'),70),'color':color_value(str(p.get('color') or '#A855F7')),'banner':https_url(str(p.get('banner') or '')),'required_role':str(role.id) if role else None,'entrants':[],'winners':{},'created_by':'dashboard:'+str(actor)}
        rid=str(uuid.uuid4())
        await self.db.insert('records',{'id':rid,'kind':'modules','name':'Giveaway · '+d['title'],'data':d})
        return f'Giveaway geplant ab {begin.isoformat()} ({rid})'

    # ---------- Interaktionen ----------
    async def modules_interaction(self,i,action,id):
        if action=='suggest':await self.suggestion_new(i);return True
        if action=='sugg_vote':await self.suggestion_vote(i,id);return True
        if action=='sugg_team':await self.suggestion_team(i,id);return True
        if action=='faq':await self.faq_answer(i,id);return True
        if action=='faq_pick':
            values=i.data.get('values',[])
            if len(values)!=1:raise ValueError('Bitte eine Frage auswählen')
            await self.faq_answer(i,values[0]);return True
        if action=='tv':await self.tempvoice_button(i,id);return True
        return False

def register_module_commands(bot):
    tree=bot.tree
    async def fail(i,e):
        msg=str(e)[:400]
        if i.response.is_done():await i.followup.send(msg,ephemeral=True)
        else:await i.response.send_message(msg,ephemeral=True)
    @tree.command(name='rank',description='Level, XP und Rang anzeigen')
    async def rank(i:discord.Interaction,mitglied:discord.Member|None=None):
        try:
            if not bot.mod_on('levels'):raise ValueError('Level & XP ist deaktiviert')
            m=mitglied or i.user;row,pos=await bot.xp_rank(m)
            if not row:raise ValueError(f'{m.display_name} hat noch keine XP')
            e=discord.Embed(description=rank_text(row,pos,m.display_name),color=0xA855F7);e.set_thumbnail(url=m.display_avatar.url)
            await i.response.send_message(embed=e)
        except Exception as e:await fail(i,e)
    @tree.command(name='leaderboard',description='Top 10 der LiveryLab Rangliste')
    async def leaderboard(i:discord.Interaction):
        try:
            if not bot.mod_on('levels'):raise ValueError('Level & XP ist deaktiviert')
            rows=await bot.db.get('member_xp','order=xp.desc&limit=10') or []
            if not rows:raise ValueError('Noch keine XP vergeben')
            medals=['🥇','🥈','🥉']
            lines=[f"{medals[n] if n<3 else f'`#{n+1}`'} <@{r['user_id']}> · Level **{r['level']}** · {r['xp']} XP" for n,r in enumerate(rows)]
            await i.response.send_message(embed=discord.Embed(title='🏆 LiveryLab Rangliste',description='\n'.join(lines),color=0xA855F7),allowed_mentions=discord.AllowedMentions.none())
        except Exception as e:await fail(i,e)
    @tree.command(name='vorschlag',description='Einen Vorschlag für LiveryLab einreichen')
    async def suggest(i:discord.Interaction):
        try:await bot.suggestion_new(i)
        except Exception as e:await fail(i,e)
    async def cmd_names(i:discord.Interaction,current:str):
        return [app_commands.Choice(name=str(c['data'].get('trigger') or c['name'])[:100],value=str(c['data'].get('trigger') or c['name'])[:100]) for c in getattr(bot,'custom_commands',[]) if current.casefold() in str(c['data'].get('trigger') or c['name']).casefold()][:25]
    @tree.command(name='cmd',description='Eigenen LiveryLab-Befehl ausführen')
    @app_commands.autocomplete(name=cmd_names)
    async def cmd(i:discord.Interaction,name:str):
        try:
            if not bot.mod_on('custom_commands'):raise ValueError('Custom Commands sind deaktiviert')
            c=bot.find_command(name)
            if not c:raise ValueError('Befehl nicht gefunden')
            if not bot.command_allowed(c,i.user):raise ValueError('Keine Berechtigung für diesen Befehl')
            await i.response.send_message(**bot.command_message(c,i.user),ephemeral=bool(c['data'].get('ephemeral')),allowed_mentions=discord.AllowedMentions.none())
        except Exception as e:await fail(i,e)
    async def faq_names(i:discord.Interaction,current:str):
        return [app_commands.Choice(name=str(r['data'].get('question') or r['name'])[:100],value=str(r['id'])) for r in getattr(bot,'faq_entries',[]) if r['data'].get('enabled',True) and current.casefold() in str(r['data'].get('question') or r['name']).casefold()][:25]
    @tree.command(name='faq',description='Häufige Fragen zu LiveryLab')
    @app_commands.autocomplete(frage=faq_names)
    async def faq(i:discord.Interaction,frage:str):
        try:await bot.faq_answer(i,frage)
        except Exception as e:await fail(i,e)
    def mod_cmd(name,action,description,with_minutes=False):
        if with_minutes:
            @tree.command(name=name,description=description)
            async def handler(i:discord.Interaction,mitglied:discord.Member,minuten:app_commands.Range[int,1,40320],grund:str=''):
                await i.response.defer(ephemeral=True)
                try:
                    if not bot.mod('moderation').get('enabled',True):raise ValueError('Moderation ist deaktiviert')
                    await i.followup.send(await bot.moderate_member(i,action,mitglied,grund,minuten),ephemeral=True)
                except Exception as e:await fail(i,e)
        else:
            @tree.command(name=name,description=description)
            async def handler(i:discord.Interaction,mitglied:discord.Member,grund:str=''):
                await i.response.defer(ephemeral=True)
                try:
                    if not bot.mod('moderation').get('enabled',True):raise ValueError('Moderation ist deaktiviert')
                    await i.followup.send(await bot.moderate_member(i,action,mitglied,grund),ephemeral=True)
                except Exception as e:await fail(i,e)
    mod_cmd('warn','warn','Mitglied verwarnen')
    mod_cmd('timeout','timeout','Mitglied stummschalten',True)
    mod_cmd('kick','kick','Mitglied vom Server entfernen')
    mod_cmd('ban','ban','Mitglied bannen')
    @tree.command(name='warnings',description='Moderationsfälle eines Mitglieds')
    async def warnings(i:discord.Interaction,mitglied:discord.Member):
        try:
            if not i.user.guild_permissions.moderate_members:raise ValueError('Fehlende Berechtigung')
            rows=await bot.db.get('mod_cases',f'user_id=eq.{mitglied.id}&order=created_at.desc&limit=15') or []
            text='\n'.join(f"`#{r['id']}` **{r['action']}** · {r['created_at'][:10]} · {discord.utils.escape_markdown(r['reason'] or '—')[:80]}" for r in rows) or 'Keine Fälle.'
            await i.response.send_message(embed=discord.Embed(title=f'⚖️ Fälle · {mitglied.display_name}',description=text,color=0x3747A6),ephemeral=True)
        except Exception as e:await fail(i,e)
    @tree.command(name='purge',description='Letzte Nachrichten im Kanal löschen (max. 100)')
    async def purge(i:discord.Interaction,anzahl:app_commands.Range[int,1,100],mitglied:discord.Member|None=None):
        await i.response.defer(ephemeral=True)
        try:
            if not i.channel.permissions_for(i.user).manage_messages:raise ValueError('Fehlende Berechtigung')
            deleted=await i.channel.purge(limit=anzahl,check=(lambda m:m.author.id==mitglied.id) if mitglied else None,bulk=True,reason=f'LiveryLab Bereinigung durch {i.user}')
            await bot.mod_case(mitglied.id if mitglied else i.user.id,i.user.id,'purge',f'{len(deleted)} Nachrichten in #{i.channel.name}')
            await bot.event_log('Moderative Massenlöschung',{'actor_id':str(i.user.id),'channel_id':str(i.channel.id),'count':len(deleted)})
            await i.followup.send(f'🧹 {len(deleted)} Nachrichten gelöscht.',ephemeral=True)
        except Exception as e:await fail(i,e)
