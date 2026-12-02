"""Read-only public team roster and explicitly approved entry-level application grants."""
import asyncio,json,logging
from datetime import datetime,timezone
import discord
from studio_launch import GUILD,SETTINGS,record_id
from studio_verify import MEMBER
from studio_roles import CREATOR,ADMIN,ADMIN_TEAM,DEV_TEAM,TICKET_TEAM,DEV,MOD,SUPPORT
log=logging.getLogger('novalab')
INFO_CATEGORY=1576520835882156035
TEAM_CHANNEL='👥｜𝘁𝗲𝗮𝗺𝗺𝗶𝘁𝗴𝗹𝗶𝗲𝗱𝗲𝗿'
EXTERNAL={'Content Creator':0xB45DA8,'Partner':0x2F8C91}
FORMS={record_id(21):'Trial Supporter',record_id(23):'Trial Developer',record_id(24):'Content Creator',record_id(25):'Partner'}
EXTRA_FORMS=json.loads("[{\"id\":\"ba5e1000-0000-4000-8000-000000000024\",\"kind\":\"forms\",\"name\":\"LiveryLab · Content Creator\",\"data\":{\"enabled\":true,\"department\":\"Content Creator\",\"questions\":[{\"label\":\"Warum möchtest du zu LiveryLab?\",\"type\":\"long\",\"max\":500,\"min\":10,\"required\":true},{\"label\":\"Wie viel Zeit hast du pro Woche?\",\"type\":\"short\",\"max\":100,\"min\":1,\"required\":true},{\"label\":\"Welche Inhalte erstellst du?\",\"type\":\"long\",\"max\":500,\"min\":5,\"required\":true},{\"label\":\"Auf welchen Plattformen bist du aktiv?\",\"type\":\"short\",\"max\":150,\"min\":1,\"required\":true},{\"label\":\"Welche Ideen hast du für LiveryLab?\",\"type\":\"long\",\"max\":500,\"min\":10,\"required\":true}],\"accepted_role_id\":\"\",\"novalab_preset\":\"studio-v1\"}},{\"id\":\"ba5e1000-0000-4000-8000-000000000025\",\"kind\":\"forms\",\"name\":\"LiveryLab · Partner\",\"data\":{\"enabled\":true,\"department\":\"Partner\",\"questions\":[{\"label\":\"Warum möchtest du zu LiveryLab?\",\"type\":\"long\",\"max\":500,\"min\":10,\"required\":true},{\"label\":\"Wie viel Zeit hast du pro Woche?\",\"type\":\"short\",\"max\":100,\"min\":1,\"required\":true},{\"label\":\"Welches Projekt vertrittst du?\",\"type\":\"long\",\"max\":500,\"min\":5,\"required\":true},{\"label\":\"Link zu deinem Projekt oder Server\",\"type\":\"short\",\"max\":300,\"min\":1,\"required\":true},{\"label\":\"Wie stellst du dir die Partnerschaft vor?\",\"type\":\"long\",\"max\":500,\"min\":10,\"required\":true}],\"accepted_role_id\":\"\",\"novalab_preset\":\"studio-v1\"}}]")
PANEL=json.loads("{\"embeds\":[{\"color\":6502056,\"image\":{\"url\":\"https://akraniss05.github.io/NovaLab-Studis-Own-Bot/panels/applications.png\"},\"title\":\"🚀 JOIN THE TEAM\",\"fields\":[{\"name\":\"🎧 Support\",\"value\":\"Einstieg als Trial Supporter.\",\"inline\":false},{\"name\":\"💼 Management\",\"value\":\"Projektkoordination · individuelle Rollenentscheidung.\",\"inline\":false},{\"name\":\"💻 Development\",\"value\":\"Einstieg als Trial Developer.\",\"inline\":false},{\"name\":\"🎬 Content Creator\",\"value\":\"Content und Social Media für LiveryLab.\",\"inline\":false},{\"name\":\"🤝 Partner\",\"value\":\"Kooperationen mit Communities und Projekten.\",\"inline\":false},{\"name\":\"📋 Ablauf\",\"value\":\"Bereich wählen → fünf Fragen → interne Prüfung → Rückmeldung. Bei Annahme wird die passende Einstiegsrolle vergeben; Managementrechte werden separat entschieden.\",\"inline\":false}],\"footer\":{\"text\":\"LIVERYLAB STUDIOS • Creating the Future\"},\"description\":\"**BUILD THE FUTURE WITH US.**\\n\\nWähle deinen Bereich und beantworte fünf kurze Fragen.\"}],\"buttons\":[{\"label\":\"Support\",\"emoji\":\"🎧\",\"style\":1,\"action\":\"apply\",\"target\":\"ba5e1000-0000-4000-8000-000000000021\"},{\"label\":\"Management\",\"emoji\":\"💼\",\"style\":1,\"action\":\"apply\",\"target\":\"ba5e1000-0000-4000-8000-000000000022\"},{\"label\":\"Development\",\"emoji\":\"💻\",\"style\":1,\"action\":\"apply\",\"target\":\"ba5e1000-0000-4000-8000-000000000023\"},{\"label\":\"Content Creator\",\"emoji\":\"🎬\",\"style\":1,\"action\":\"apply\",\"target\":\"ba5e1000-0000-4000-8000-000000000024\"},{\"label\":\"Partner\",\"emoji\":\"🤝\",\"style\":1,\"action\":\"apply\",\"target\":\"ba5e1000-0000-4000-8000-000000000025\"}],\"selects\":[],\"content\":\"\"}")
def roster_order(ranks,external):
    return [CREATOR,ADMIN,ADMIN_TEAM,ranks['Head Developer'],DEV,ranks['Trial Developer'],MOD,ranks['Junior Mod'],SUPPORT,ranks['Junior Supporter'],ranks['Trial Supporter'],DEV_TEAM,TICKET_TEAM,external['Content Creator'],external['Partner']]
def roster_groups(members,order):
    groups={str(rid):[] for rid in order}
    for member in members:
        if member.bot:continue
        ids={str(r.id) for r in member.roles}
        for rid in order:
            if str(rid) in ids:
                groups[str(rid)].append(str(member.id));break
    return {rid:sorted(set(ids),key=int) for rid,ids in groups.items() if ids}
def roster_cards(groups,names):
    blocks=[]
    for rid,users in groups.items():
        # One entry per person, split large roles across bounded pages.
        for start in range(0,len(users),35):
            blocks.append('**'+discord.utils.escape_markdown(names.get(rid,'Rang'))+' · '+str(len(users))+(' · Fortsetzung' if start else '')+'**\n'+'\n'.join(f'• <@{u}>' for u in users[start:start+35]))
    pages=[];page=''
    for block in blocks:
        if len(page)+len(block)+2>3500:pages.append(page);page=''
        page+=('\n\n' if page else '')+block
    if page:pages.append(page)
    return pages or ['Aktuell sind keine Teammitglieder eingetragen.']
def roster_color_pages(groups,roles):
    blocks=[]
    for rid,users in groups.items():
        role=roles.get(rid)
        if not role:continue
        for start in range(0,len(users),30):
            text=f'### <@&{rid}> · {len(users)}'+(' · Fortsetzung' if start else '')+'\n'+'\n'.join(f'• <@{uid}>' for uid in users[start:start+30])
            blocks.append((role.colour.value or 0x64748B,text))
    pages=[];page=[];length=0
    for block in blocks:
        if page and (len(page)>=8 or length+len(block[1])>3200):pages.append(page);page=[];length=0
        page.append(block);length+=len(block[1])
    if page:pages.append(page)
    return pages or [[(0x64748B,'Aktuell sind keine Teammitglieder eingetragen.')]]
def roster_view(blocks,part,total,member_count=0):
    v=discord.ui.LayoutView(timeout=None)
    v.add_item(discord.ui.Container(discord.ui.TextDisplay(f'## 👥 LIVERYLAB | TEAM\n**Die Menschen hinter LiveryLab Studios.**\n-# {member_count} Teammitglieder · automatisch aktualisiert'),accent_colour=0x8B5CF6))
    for color,text in blocks:v.add_item(discord.ui.Container(discord.ui.TextDisplay(text),accent_colour=color))
    if total>1:v.add_item(discord.ui.TextDisplay(f'-# Seite {part}/{total}'))
    return v
class StudioTeam:
    def team_dirty(self):
        self._studio_team_dirty=True
    async def studio_team_setup(self):
        if self.guild_id!=GUILD:return
        settings=await self.record(SETTINGS);d=settings['data']
        if d.get('team_setup_v1')=='ready':return
        ranks=d.get('studio_rank_ids',{})
        if not all(name in ranks for name in ('Trial Supporter','Trial Developer','Head Developer','Junior Mod','Junior Supporter')):raise ValueError('Rangrollen zuerst einrichten')
        g=self.guild();roles={r.id:r for r in await g.fetch_roles()};me=await g.fetch_member(self.user.id)
        external={}
        for name,color in EXTERNAL.items():
            saved=d.get('studio_external_roles',{}).get(name)
            matches=[r for r in roles.values() if r.name==name]
            if len(matches)>1:raise ValueError('Rolle nicht eindeutig: '+name)
            role=roles.get(int(saved)) if saved else (matches[0] if matches else None)
            if role and role.name!=name:raise ValueError('Gespeicherte Rolle wurde umbenannt')
            if not role:
                role=await g.create_role(name=name,colour=discord.Colour(color),permissions=discord.Permissions.none(),hoist=True,mentionable=False,reason='LiveryLab Bewerbungsrollen')
                roles[role.id]=role
            if role.managed or role>=me.top_role or role.permissions.value!=0:raise ValueError('Unsichere Bewerbungsrolle: '+name)
            if any(c.overwrites_for(role).pair()[0].value for c in await g.fetch_channels()):raise ValueError('Partner-/Creator-Rolle besitzt unerwartete Sonderrechte')
            if role.colour.value!=color or not role.hoist or role.mentionable:
                role=await role.edit(colour=discord.Colour(color),hoist=True,mentionable=False,reason='LiveryLab Rollen-Design')
            external[name]=str(role.id)
        # Protect roles before publishing the new application buttons.
        settings=await self.record(SETTINGS);d=settings['data']
        if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{settings['version']}",{'data':{**d,'studio_external_roles':external}}):raise RuntimeError('Einstellungen gleichzeitig geändert')
        security=await self.record(record_id(40),'security');sd=security['data']
        protected=sorted(set(map(str,sd.get('protected_roles',[])))|set(external.values()))
        if protected!=sd.get('protected_roles') and not await self.db.patch('records',f"id=eq.{security['id']}&version=eq.{security['version']}",{'data':{**sd,'protected_roles':protected}}):raise RuntimeError('Sicherheit gleichzeitig geändert')
        for f in EXTRA_FORMS:
            existing=await self.db.get('records',f"id=eq.{f['id']}&limit=1")
            if not existing:await self.db.insert('records',f)
            elif existing[0]['kind']!='forms' or existing[0]['data'].get('department')!=f['data']['department']:raise ValueError('Formular-ID belegt')
        targets={**ranks,**external}
        for fid,name in FORMS.items():
            f=await self.record(fid,'forms');fd=f['data'];new={**fd,'accepted_role_id':str(targets[name]),'auto_entry_role':name}
            if new!=fd and not await self.db.patch('records',f"id=eq.{fid}&version=eq.{f['version']}",{'data':new}):raise RuntimeError('Formular gleichzeitig geändert')
        r=await self.record(record_id(31),'panels');pd=r['data'];c=await self.channel(pd['channel_id']);msg=await c.fetch_message(int(pd['message_id']))
        if msg.author.id!=self.user.id:raise ValueError('Fremdes Bewerbungspanel')
        new={**pd,**PANEL}
        await self.edit_panel(msg,new)
        if new!=pd and not await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':new}):raise RuntimeError('Panel gleichzeitig geändert')
        settings=await self.record(SETTINGS);d=settings['data']
        if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{settings['version']}",{'data':{**d,'team_setup_v1':'ready'}}):raise RuntimeError('Einstellungen gleichzeitig geändert')
        await self.refresh();self.team_dirty()
    async def application_entry_role(self,s):
        name=FORMS.get(s['form_id'])
        if not name or s['status']!='accepted':return False
        marker=(s.get('answers') or {}).get('_entry_role_grant') or {}
        if marker.get('state')!='pending' or marker.get('name')!=name:return False
        settings=await self.record(SETTINGS);d=settings['data']
        target=({**d.get('studio_rank_ids',{}),**d.get('studio_external_roles',{})}).get(name)
        if not target:raise ValueError('Einstiegsrolle noch nicht eingerichtet')
        g=self.guild();roles={r.id:r for r in await g.fetch_roles()};role=roles.get(int(target));me=await g.fetch_member(self.user.id)
        if not role or role.name!=name or role.managed or role>=me.top_role or role.permissions.value!=0:raise ValueError('Einstiegsrolle nicht sicher zuweisbar')
        member=await g.fetch_member(int(s['user_id']))
        if member.bot or MEMBER not in {r.id for r in member.roles}:raise ValueError('Bewerber muss verifiziert sein')
        # Never demote an existing higher-rank staff member by adding an unnecessary trial role.
        ranks=d.get('studio_rank_ids',{})
        higher={'Trial Supporter':{SUPPORT,MOD,int(ranks.get('Junior Supporter',0)),int(ranks.get('Junior Mod',0)),CREATOR,ADMIN,ADMIN_TEAM},'Trial Developer':{DEV,int(ranks.get('Head Developer',0)),CREATOR,ADMIN,ADMIN_TEAM}}.get(name,set())
        if not higher.intersection(r.id for r in member.roles) and role not in member.roles:
            await member.add_roles(role,reason='LiveryLab: Bewerbung angenommen')
        answers=dict(s['answers']);answers['_entry_role_grant']={**marker,'state':'granted','role_id':str(role.id),'at':datetime.now(timezone.utc).isoformat()}
        if not await self.db.patch('application_sessions',f"id=eq.{s['id']}&status=eq.accepted&page=eq.{s['page']}&answers->_entry_role_grant->>state=eq.pending",{'answers':answers}):raise RuntimeError('Rollenstatus gleichzeitig geändert')
        self.team_dirty()
        return True
    async def studio_application_role_retry(self):
        if self.guild_id!=GUILD:return
        rows=await self.db.get('application_sessions','status=eq.accepted&answers->_entry_role_grant->>state=eq.pending&limit=50')
        for s in rows:
            async with self.locks.setdefault('application-role:'+s['id'],asyncio.Lock()):
                try:
                    current=(await self.db.get('application_sessions',f"id=eq.{s['id']}&limit=1"))[0]
                    await self.application_entry_role(current)
                except Exception:log.exception('Bewerbungsrolle noch nicht vergeben: %s',s['id'])
    async def studio_team_channel(self):
        g=self.guild();settings=await self.record(SETTINGS);d=settings['data']
        channels=list(g.channels);parent=next((c for c in channels if c.id==INFO_CATEGORY and isinstance(c,discord.CategoryChannel)),None)
        if not parent:raise ValueError('Informationskategorie fehlt')
        saved=d.get('team_channel_id')
        c=next((c for c in channels if str(c.id)==str(saved)),None) if saved else None
        if not c:
            matches=[c for c in channels if getattr(c,'category_id',None)==INFO_CATEGORY and isinstance(c,discord.TextChannel) and c.name in (TEAM_CHANNEL,'teammitglieder')]
            if len(matches)>1:raise ValueError('Teamliste nicht eindeutig')
            if matches:c=matches[0]
        member=g.get_role(MEMBER)
        if not member:raise ValueError('Mitgliedsrolle fehlt')
        ow={g.default_role:discord.PermissionOverwrite(view_channel=False,send_messages=False),member:discord.PermissionOverwrite(view_channel=True,read_message_history=True,send_messages=False,add_reactions=False,create_public_threads=False,create_private_threads=False,send_messages_in_threads=False),g.me:discord.PermissionOverwrite(view_channel=True,send_messages=True,read_message_history=True,manage_messages=True)}
        if not c:c=await g.create_text_channel(TEAM_CHANNEL,category=parent,overwrites=ow,topic='LiveryLab Studios – automatisch aktualisierte Teamliste',reason='LiveryLab Teamliste')
        if not isinstance(c,discord.TextChannel) or c.category_id!=INFO_CATEGORY:raise ValueError('Teamliste liegt im falschen Bereich')
        for role,changes in ((g.default_role,{'view_channel':False,'send_messages':False}),(member,{'view_channel':True,'read_message_history':True,'send_messages':False}),(g.me,{'view_channel':True,'send_messages':True,'read_message_history':True})):
            perms=c.overwrites_for(role)
            if any(getattr(perms,k)!=v for k,v in changes.items()):
                for k,v in changes.items():setattr(perms,k,v)
                await c.set_permissions(role,overwrite=perms,reason='LiveryLab Teamliste')
        if c.name=='teammitglieder' and str(c.id)==str(saved) and c.topic in ('LiveryLab Studios – automatisch aktualisierte Teamliste','NovaLab Studios – automatisch aktualisierte Teamliste'):
            c=await c.edit(name=TEAM_CHANNEL,reason='LiveryLab einheitliche Kanalnamen')
        if str(c.id)!=str(saved):
            if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{settings['version']}",{'data':{**d,'team_channel_id':str(c.id),'team_message_ids':[]}}):raise RuntimeError('Teamliste gleichzeitig geändert')
        return c
    async def studio_team_refresh(self):
        if self.guild_id!=GUILD:return
        if self.config.get('settings',{}).get('team_setup_v1')!='ready':return
        current=datetime.now(timezone.utc)
        last=getattr(self,'_studio_team_last',None)
        if last and not getattr(self,'_studio_team_dirty',False) and (current-last).total_seconds()<600:return
        async with self.locks.setdefault('studio:team-list',asyncio.Lock()):
            self._studio_team_dirty=False
            try:
                c=await self.studio_team_channel()
                settings=await self.record(SETTINGS);d=settings['data']
                order=roster_order(d['studio_rank_ids'],d['studio_external_roles'])
                roles={str(r.id):r for r in await self.guild().fetch_roles()}
                members=[m async for m in self.guild().fetch_members(limit=None)]
                groups=roster_groups(members,order);pages=roster_color_pages(groups,roles)
                ids=list(d.get('team_message_ids',[]));signature=(str(c.id),tuple(pages))
                # Verify existing messages after a manual deletion.
                # Recover owned roster messages after interrupted persistence, never delete arbitrary messages.
                known=[]
                for mid in ids:
                    try:msg=await c.fetch_message(int(mid))
                    except discord.NotFound:continue
                    if msg.author.id==self.user.id and any(getattr(x,'content','').startswith(('## 👥 NOVALAB | TEAM MEMBERS','## 👥 LIVERYLAB | TEAM')) for comp in msg.components for x in getattr(comp,'children',[])):known.append(msg)
                # History recovery is only needed after startup or missing tracked messages.
                recover=getattr(self,'_studio_team_signature',None) is None or len(known)!=len(ids)
                async for msg in c.history(limit=100 if recover else 0):
                    if msg.author.id==self.user.id and any(getattr(x,'content','').startswith(('## 👥 NOVALAB | TEAM MEMBERS','## 👥 LIVERYLAB | TEAM')) for comp in msg.components for x in getattr(comp,'children',[])):known.append(msg)
                known=list({msg.id:msg for msg in known}.values())
                known.sort(key=lambda msg:msg.id)
                if signature==getattr(self,'_studio_team_signature',None) and len(known)==len(pages) and [str(x.id) for x in known]==ids:
                    self._studio_team_last=current;return
                result=[]
                for idx,page in enumerate(pages):
                    view=roster_view(page,idx+1,len(pages),sum(map(len,groups.values())))
                    if idx<len(known):msg=await known[idx].edit(view=view,allowed_mentions=discord.AllowedMentions.none())
                    else:msg=await c.send(view=view,allowed_mentions=discord.AllowedMentions.none())
                    result.append(str(msg.id))
                for msg in known[len(pages):]:await msg.delete()
                settings=await self.record(SETTINGS);d=settings['data']
                if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{settings['version']}",{'data':{**d,'team_message_ids':result}}):raise RuntimeError('Teamliste gleichzeitig geändert')
                self._studio_team_signature=signature;self._studio_team_last=current
            except Exception:
                self.team_dirty();raise
