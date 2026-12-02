"""LiveryLab role ladder. Reuse IDs, protect ownership, no automatic staff promotions."""
import logging, asyncio
import discord
from studio_launch import GUILD, SETTINGS, record_id
from studio_orders import CUSTOMER, ADMIN_IDS
from studio_verify import MEMBER
from studio_tickets import CATEGORY_TEAMS
log=logging.getLogger('novalab')
CREATOR=1576442809299369984
RETIRED_COFOUNDER=1576442809731522644
ADMIN=1576442811249856646
ADMIN_TEAM=1576543404811231343
TICKET_TEAM=1576543397647224872
DEV_TEAM=1576543399111295006
SUPPORT=1576442814101721168
MOD=1576442813166649364
DEV=1576442811937591327
BOT_BADGE=1576442816303730758
SYSTEM_NAME='System of LiveryLab'
SYSTEM_COLOR=0x35115C
ROLE_STYLE={
CREATOR:('Creator of LiveryLab Studios',0xD7263D),
ADMIN:('Administration',0x3747A6),
ADMIN_TEAM:('LiveryLab Administration',0x4543A3),
DEV:('Developer',0x4168B5),
MOD:('Moderator',0x5665B0),
SUPPORT:('Supporter',0x7261BE),
CUSTOMER:('Kunde',0x2A9D8F),
BOT_BADGE:('Bots',0x65748B),
1576442816777687176:('Updates',0x6366B5),
MEMBER:('Mitglied',0x8795AD),
TICKET_TEAM:('LiveryLab Team Ticket',0x7763C8),
DEV_TEAM:('LiveryLab Team Development',0x4266B6),
1576558904429641880:('News',0x5368B6),
1576558905402589337:('Giveaway',0x9B7AD1),
1576558906883317772:('Events',0x8667C4),
1576558907940413554:('Angebote',0x547EAF),
}
NEW_RANKS={
'Trial Supporter':0xA79ADB,
'Junior Supporter':0x9381D3,
'Junior Mod':0x8192CB,
'Trial Developer':0x849DD8,
'Head Developer':0x294987,
}
NOTIFY={1576442816777687176,1576558904429641880,1576558905402589337,1576558906883317772,1576558907940413554}
STAFF_IDS=ADMIN_IDS|{DEV,MOD,SUPPORT,TICKET_TEAM,DEV_TEAM}
PROTECTED=STAFF_IDS|{CREATOR,CUSTOMER,BOT_BADGE,RETIRED_COFOUNDER}
def privileged_role(rid,config):
    settings=config.get('settings',{})
    known={str(MEMBER),*map(str,PROTECTED),*map(str,settings.get('studio_rank_ids',{}).values()),*map(str,settings.get('studio_external_roles',{}).values()),*map(str,config.get('security',{}).get('protected_roles',[]))}
    system=settings.get('studio_system_role_id')
    if system:known.add(str(system))
    return str(rid) in known
def rank_permissions(name):
    p=discord.Permissions.none()
    if name in ('Creator of LiveryLab Studios','Administration'):p.administrator=True
    if name in ('Junior Mod','Moderator'):
        p.manage_messages=True;p.moderate_members=True
    if name=='Moderator':
        p.kick_members=True;p.ban_members=True;p.manage_nicknames=True
    return p
def role_order(ranks,system):
    return [system,CREATOR,ADMIN,ADMIN_TEAM,DEV_TEAM,ranks['Head Developer'],DEV,ranks['Trial Developer'],TICKET_TEAM,MOD,ranks['Junior Mod'],SUPPORT,ranks['Junior Supporter'],ranks['Trial Supporter'],CUSTOMER,BOT_BADGE,1576442816777687176,1576558904429641880,1576558905402589337,1576558906883317772,1576558907940413554,MEMBER]
async def scoped_access(c,role,send=True,move=False):
    ow=c.overwrites_for(role)
    before=ow.pair()
    ow.view_channel=True;ow.read_message_history=True
    if send:ow.send_messages=True
    if isinstance(c,discord.VoiceChannel):
        ow.connect=True;ow.speak=True
        if move:ow.move_members=True
    if ow.pair()!=before:await c.set_permissions(role,overwrite=ow,reason='LiveryLab Rollenmatrix')
class StudioRoles:
    async def studio_branding_sync(self):
        if self.guild_id!=GUILD or getattr(self,'_branding_roles_ready',False):return
        settings=(await self.record(SETTINGS))['data']
        g=self.guild();roles={r.id:r for r in await g.fetch_roles()}
        targets={rid:name for rid,(name,color) in ROLE_STYLE.items() if 'LiveryLab' in name}
        system=settings.get('studio_system_role_id')
        if system:targets[int(system)]=SYSTEM_NAME
        failed=False
        for rid,name in targets.items():
            role=roles.get(rid)
            if role is None or role.name==name:continue
            if 'novalab' not in role.name.replace(' ','').casefold():continue
            try:await role.edit(name=name,reason='LiveryLab Rebranding – nur Name')
            except discord.HTTPException:
                failed=True;log.warning('Rollenname nicht änderbar: %s',rid)
        self._branding_roles_ready=not failed
        self.team_dirty()
    async def studio_roles_setup(self):
        if self.guild_id!=GUILD:return
        settings=await self.record(SETTINGS)
        if settings['data'].get('studio_roles_v3')=='ready':return
        if settings['data'].get('studio_roles_v3')=='partial' and getattr(self,'_role_partial_checked',False):return
        g=self.guild();roles={r.id:r for r in await g.fetch_roles()}
        me=await g.fetch_member(self.user.id)
        if not me.guild_permissions.manage_roles or not me.guild_permissions.manage_channels:raise ValueError('Bot benötigt Rollen- und Kanalverwaltung')
        skipped=[]
        # Never grant a new administrator permission to unknown holders of the founder role.
        creator=roles.get(CREATOR)
        holders=[]
        if creator:
            async for member in g.fetch_members(limit=None):
                if CREATOR in {r.id for r in member.roles}:holders.append(member.id)
        creator_safe=all(uid==g.owner_id for uid in holders)
        if not creator_safe:skipped.append('Creator: bisherige Founder-Rolle hat weitere Mitglieder; Administratorrechte nicht erweitert')
        # Add only the explicitly requested ranks. Reuse a prior creation by exact name or persisted ID.
        rank_ids={}
        saved=settings['data'].get('studio_rank_ids',{})
        for name,color in NEW_RANKS.items():
            stored=roles.get(int(saved[name])) if name in saved else None
            matches=[r for r in roles.values() if r.name==name]
            if len(matches)>1 or (stored and matches and stored.id!=matches[0].id):raise ValueError(f'Rolle {name} nicht eindeutig')
            role=stored or (matches[0] if matches else None)
            if role is None:
                role=await g.create_role(name=name,permissions=discord.Permissions.none(),colour=discord.Colour(color),hoist=True,mentionable=False,reason='LiveryLab Rangstufen')
                roles[role.id]=role
            if role.managed or role>=me.top_role:raise ValueError(f'Rang {name} ist nicht bearbeitbar')
            rank_ids[name]=role.id
        # The integration's actual top role may be managed by Discord. A display-only role is the fallback.
        managed=next((r for r in me.roles if r.is_bot_managed() and r.tags and r.tags.bot_id==me.id),None)
        system=None
        if managed:
            try:
                if managed.name!=SYSTEM_NAME or managed.colour.value!=SYSTEM_COLOR or not managed.hoist:
                    managed=await managed.edit(name=SYSTEM_NAME,colour=discord.Colour(SYSTEM_COLOR),hoist=True,reason='LiveryLab Systemdarstellung')
                system=managed;roles[system.id]=system
            except discord.HTTPException:
                log.info('Verwaltete Bot-Rolle nicht selbst änderbar; verwende Anzeigenrolle')
        if system is None:
            saved_system=settings['data'].get('studio_system_role_id')
            candidate=roles.get(int(saved_system)) if saved_system else None
            matches=[r for r in roles.values() if r.name==SYSTEM_NAME and not r.managed]
            if len(matches)>1:raise ValueError('System-Anzeigenrolle nicht eindeutig')
            system=(candidate if candidate and not candidate.managed else None) or (matches[0] if matches else None)
            if system is None:
                system=await g.create_role(name=SYSTEM_NAME,permissions=discord.Permissions.none(),colour=discord.Colour(SYSTEM_COLOR),hoist=True,mentionable=False,reason='LiveryLab System-Anzeigenrolle')
            if system.managed or system>=me.top_role:raise ValueError('System-Anzeigenrolle nicht bearbeitbar')
            # Do not silently use a pre-existing role shared with people.
            async for member in g.fetch_members(limit=None):
                if system.id in {r.id for r in member.roles} and member.id!=me.id:raise ValueError('System-Anzeigenrolle gehört nicht ausschließlich dem Bot')
            system=await system.edit(name=SYSTEM_NAME,colour=discord.Colour(SYSTEM_COLOR),permissions=discord.Permissions.none(),hoist=True,mentionable=False,reason='LiveryLab Systemdarstellung')
            if system not in me.roles:await me.add_roles(system,reason='LiveryLab Systemdarstellung')
            roles[system.id]=system
        settings=await self.record(SETTINGS);d=settings['data']
        if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{settings['version']}",{'data':{**d,'studio_rank_ids':{name:str(rid) for name,rid in rank_ids.items()},'studio_system_role_id':str(system.id)}}):raise RuntimeError('Rangkonfiguration gleichzeitig geändert')
        # Protect new staff before adding any channel permissions.
        rank_set=set(rank_ids.values());staff=STAFF_IDS|rank_set
        security_rows=await self.db.get('records','kind=eq.security&limit=2')
        if len(security_rows)!=1:raise ValueError('Sicherheitskonfiguration nicht eindeutig')
        r=security_rows[0];d=r['data']
        protected=(set(map(str,d.get('protected_roles',[])))|set(map(str,PROTECTED|rank_set|{system.id})))-{str(RETIRED_COFOUNDER)}
        new={**d,'protected_roles':sorted(protected),'whitelist_roles':[x for x in d.get('whitelist_roles',[]) if str(x)!=str(RETIRED_COFOUNDER)]}
        if new!=d and not await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':new}):raise RuntimeError('Sicherheitskonfiguration gleichzeitig geändert')
        await self.refresh()
        old=roles.get(RETIRED_COFOUNDER)
        if old:
            if old.managed or old>=me.top_role:skipped.append('Co-Founder: bitte alte Rolle manuell entfernen')
            else:
                await old.delete(reason='LiveryLab: Co-Founder-Rolle auf ausdrücklichen Wunsch entfernt')
                roles.pop(old.id,None)
        styles={**ROLE_STYLE,**{rank_ids[name]:(name,color) for name,color in NEW_RANKS.items()}}
        for rid,(name,color) in styles.items():
            role=roles.get(rid)
            if not role or role.managed or role>=me.top_role:
                skipped.append(name+': nicht bearbeitbar');continue
            perms=rank_permissions(name)
            if rid==CREATOR and not creator_safe:perms=discord.Permissions.none()
            # Discord cannot grant a permission the bot itself lacks.
            if perms.administrator and not me.guild_permissions.administrator:
                skipped.append(name+': Bot hat keine Administratorrechte');perms=role.permissions
            elif not me.guild_permissions.administrator and (perms.value & ~me.guild_permissions.value):
                skipped.append(name+': Bot fehlen einzelne Berechtigungen');perms=discord.Permissions(perms.value & me.guild_permissions.value)
            kw={}
            if role.name!=name:kw['name']=name
            if role.colour.value!=color:kw['colour']=discord.Colour(color)
            if not role.hoist:kw['hoist']=True
            if role.permissions!=perms:kw['permissions']=perms
            if role.mentionable and rid not in (TICKET_TEAM,DEV_TEAM):kw['mentionable']=False
            try:
                if kw:roles[rid]=await role.edit(**kw,reason='LiveryLab Rollenmatrix und Design')
            except discord.HTTPException:
                skipped.append(name+': Discord verweigert Änderung')
        if creator_safe and CREATOR in roles and roles[CREATOR]<me.top_role and roles[CREATOR].permissions.administrator:
            owner=await g.fetch_member(g.owner_id)
            if roles[CREATOR] not in owner.roles:await owner.add_roles(roles[CREATOR],reason='LiveryLab Creator – ausschließlich Serverinhaber')
        # The cosmetic system role and all editable rank roles are ordered in their existing slots,
        # without moving integration roles or roles the bot cannot manage.
        roles={r.id:r for r in await g.fetch_roles()}
        me=await g.fetch_member(self.user.id)
        hierarchy=role_order(rank_ids,system.id)
        editable=[roles[rid] for rid in hierarchy if rid in roles and not roles[rid].managed and roles[rid]<me.top_role]
        slots=sorted((r.position for r in editable),reverse=True)
        if len(set(slots))==len(slots):
            positions={role:pos for role,pos in zip(editable,slots) if role.position!=pos}
            if positions:
                try:await g.edit_role_positions(positions=positions,reason='LiveryLab Ranghierarchie')
                except discord.HTTPException:skipped.append('Rangreihenfolge: Discord verweigert Änderung')
        else:skipped.append('Rangreihenfolge: uneindeutige Rollenpositionen')
        roles={r.id:r for r in await g.fetch_roles()}
        if system.id in roles and CREATOR in roles and roles[system.id]<=roles[CREATOR]:skipped.append('Systemrolle muss manuell über Creator verschoben werden')
        expected=[rid for rid in hierarchy if rid in roles]
        if [r.id for r in sorted(roles.values(),reverse=True) if r.id in expected]!=expected:skipped.append('Rangfolge weicht vom Soll ab; Rollen-Hierarchie prüfen')
        if managed and managed.id!=system.id and managed.hoist:skipped.append('Verwaltete Bot-Rolle separat sichtbar; Anzeige ggf. manuell deaktivieren')
        for role in roles.values():
            if role.is_default() or role.managed or role.id in (CREATOR,ADMIN):continue
            if role.permissions.administrator:skipped.append(f'{role.name}: unerwartete Administratorrechte – manuell prüfen')
        support_ranks={SUPPORT,MOD,TICKET_TEAM,rank_ids['Trial Supporter'],rank_ids['Junior Supporter'],rank_ids['Junior Mod']}
        development_ranks={DEV,DEV_TEAM,rank_ids['Trial Developer'],rank_ids['Head Developer']}
        move_ranks={SUPPORT,MOD,rank_ids['Junior Supporter'],rank_ids['Junior Mod'],rank_ids['Head Developer']}
        category_roles={1576520863522488401:staff,1576520872414543882:ADMIN_IDS,1576520879330824255:ADMIN_IDS|development_ranks,1576520885580603453:ADMIN_IDS|{MOD,rank_ids['Junior Mod']}}
        channels=await g.fetch_channels()
        for ch in channels:
            if isinstance(ch,discord.TextChannel) and (ch.name=='💳｜𝘇𝗮𝗵𝗹𝘂𝗻𝗴𝘀-𝗹𝗼𝗴𝘀' or ch.category_id==1576520885580603453):continue
            cat=ch.id if isinstance(ch,discord.CategoryChannel) else getattr(ch,'category_id',None)
            if cat not in category_roles:continue
            if ch.permissions_for(g.default_role).view_channel or ch.permissions_for(roles[MEMBER]).view_channel:raise ValueError(f'Privater Bereich unerwartet öffentlich: {ch.name}')
            for rid in category_roles[cat]:
                if rid in roles:await scoped_access(ch,roles[rid],not isinstance(ch,discord.VoiceChannel),rid in move_ranks or rid in ADMIN_IDS)
        # Support waiting room/talk and team voice channels: scoped move, never global admin.
        for ch in channels:
            if isinstance(ch,discord.VoiceChannel) and ch.category_id==1576520855394062407:
                for rid in (support_ranks|ADMIN_IDS)&roles.keys():
                    ow=ch.overwrites_for(roles[rid]);before=ow.pair()
                    ow.view_channel=True;ow.connect=True;ow.speak=True
                    if rid in move_ranks or rid in ADMIN_IDS:ow.move_members=True
                    if before!=ow.pair():await ch.set_permissions(roles[rid],overwrite=ow,reason='LiveryLab Support-Voice')
        for n,key in CATEGORY_TEAMS.items():
            record=await self.record(record_id(n),'ticket_categories');d=record['data']
            team_ids={'ticket':support_ranks,'development':development_ranks,'admin':set()}[key]
            desired=[str(rid) for rid in sorted((team_ids|ADMIN_IDS)&roles.keys())]
            for t in await self.fetch_all('tickets',f"category_id=eq.{record['id']}&status=in.(open,claimed,closed)&order=id"):
                if not t.get('channel_id'):continue
                async with self.locks.setdefault(f"ticket-action:{t['id']}",asyncio.Lock()):
                    current=(await self.db.get('tickets',f"id=eq.{t['id']}&limit=1"))[0]
                    if current['category_id']!=record['id'] or current['status'] not in ('open','claimed','closed'):continue
                    try:ch=await self.channel(current['channel_id'])
                    except discord.NotFound:continue
                    if ch.permissions_for(g.default_role).view_channel or ch.permissions_for(roles[MEMBER]).view_channel:raise ValueError('Ticketkanal unerwartet öffentlich')
                    for rid in desired:await scoped_access(ch,roles[int(rid)])
                    await self.refresh_ticket_card(ch,current,record)
            if desired!=list(map(str,d.get('support_roles',[]))):
                if not await self.db.patch('records',f"id=eq.{record['id']}&version=eq.{record['version']}",{'data':{**d,'support_roles':desired}}):raise RuntimeError('Ticketkategorie gleichzeitig geändert')
        for ch in await g.fetch_channels():
            for rid in NOTIFY|{CUSTOMER}|({system.id} if not system.managed else set()):
                role=roles.get(rid)
                if role and ch.overwrites_for(role).view_channel is True:
                    ow=ch.overwrites_for(role);ow.view_channel=None
                    await ch.set_permissions(role,overwrite=ow,reason='LiveryLab: Badge ohne Sonderzugriff')
        settings=await self.record(SETTINGS);d=settings['data']
        actual=[r.name for r in sorted(roles.values(),reverse=True) if r.id in hierarchy]
        new={**d,'self_role_ids':[str(rid) for rid in NOTIFY if rid in roles],'studio_roles_v3':'partial' if skipped else 'ready','studio_roles_skipped':skipped,'studio_role_hierarchy':actual}
        if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{settings['version']}",{'data':new}):raise RuntimeError('Einstellungen gleichzeitig geändert')
        await self.refresh()
        self._role_partial_checked=True
        log.info('LiveryLab Rangrollen aktualisiert; Einschränkungen: %s',skipped)
