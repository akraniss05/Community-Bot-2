"""LiveryLab Store-Center: Kundennummern, Löschen aus dem Dashboard und die Dashboard-Zugangsrolle.

- Jede Bestellung erhält die stabile Kundennummer ihres Käufers (LL-00001 …), vergeben atomar in der Datenbank.
- Nur der Owner kann abgeschlossene oder stornierte Bestellungen aus dem Dashboard löschen (weich, Transkript bleibt).
- Der Bot erstellt die rechtefreie Rolle „Dashboard“ (Admin) und „Dashboard *“ (Owner); nur Mitglieder mit dieser Rolle (und der Owner)
  dürfen das Dashboard nutzen. Die Mitgliederliste wird nach Rollenänderungen und regelmäßig synchronisiert.
"""
import asyncio, logging, re
from datetime import datetime, timezone
import discord
from core import snowflake
log=logging.getLogger('novalab')
DASHBOARD_ROLE_NAME='Dashboard'
OWNER_ROLE_NAME='Dashboard *'
LEGACY_NAMES={'owner':('👑 LiveryLab Owner',),'dashboard':('🛡️ LiveryLab Dashboard',)}
# Art: (Name, Farbe, Einstellungs-Schlüssel, Dashboard-Stufe)
ACCESS_ROLES={'owner':(OWNER_ROLE_NAME,0xF59E0B,'owner_role_id','owner'),'dashboard':(DASHBOARD_ROLE_NAME,0xEC4899,'dashboard_role_id','admin')}
OWNER_ONLY_ACTIONS=frozenset({'order_delete'})
CUSTOMER_NUMBER=re.compile(r'^LL-\d{5,}$')

def customer_label(order,user_id):
    """Anzeige der Kundennummer; ältere Bestellungen ohne Nummer zeigen die Discord-ID."""
    n=str((order or {}).get('customer_number') or '')
    return n if CUSTOMER_NUMBER.match(n) else str(user_id or '—')
def deletable(t):
    """Nur beendete Käufe (abgeschlossen) oder stornierte/geschlossene Bestellungen dürfen gelöscht werden."""
    o=(t.get('metadata') or {}).get('shop_order') or {}
    if o.get('source')!='price_panel' or o.get('dashboard_deleted_at'):return False
    return bool(o.get('completed_at')) or t.get('status') in ('closed','archived')
def deleted(t):
    return bool(((t.get('metadata') or {}).get('shop_order') or {}).get('dashboard_deleted_at'))

class StudioStoreCenter:
    # ---------- Kundennummern ----------
    async def store_customer_number(self,user_id):
        try:
            n=await self.db.rpc('assign_customer_number',{'p_user':str(int(user_id))})
            n=n[0] if isinstance(n,list) else n
            return n if isinstance(n,str) and CUSTOMER_NUMBER.match(n) else None
        except Exception:
            # Bestellung nie an der Nummernvergabe scheitern lassen; der Abgleich vergibt sie nachträglich.
            log.exception('Kundennummer wird nachträglich vergeben');return None
    async def store_customer_backfill(self):
        rows=await self.db.get('tickets','metadata->shop_order->>source=eq.price_panel&metadata->shop_order->>customer_number=is.null&select=id,user_id,status,metadata&order=id&limit=50') or []
        for t in rows:
            async with self.locks.setdefault(f"ticket-action:{t['id']}",asyncio.Lock()):
                n=await self.store_customer_number(t['user_id'])
                if not n:return
                current=(await self.db.get('tickets',f"id=eq.{t['id']}&limit=1"))[0]
                meta=dict(current.get('metadata') or {});o=dict(meta.get('shop_order') or {})
                if o.get('customer_number'):continue
                o['customer_number']=n;meta['shop_order']=o
                await self.db.patch('tickets',f"id=eq.{t['id']}&metadata->shop_order->>customer_number=is.null",{'metadata':meta})

    # ---------- Bestellung löschen (Dashboard, nur Owner) ----------
    async def store_order_delete(self,p,actor):
        tid=int(p['ticket_id'])
        async with self.locks.setdefault(f'ticket-action:{tid}',asyncio.Lock()):
            rows=await self.db.get('tickets',f'id=eq.{tid}&limit=1')
            if not rows:raise ValueError('Bestellung nicht gefunden')
            t=rows[0]
            if not deletable(t):raise ValueError('Nur abgeschlossene oder stornierte Bestellungen können gelöscht werden')
            meta=dict(t['metadata']);o=dict(meta['shop_order'])
            o.update(dashboard_deleted_at=datetime.now(timezone.utc).isoformat(),dashboard_deleted_by=str(actor))
            meta['shop_order']=o
            if not await self.db.patch('tickets',f"id=eq.{tid}&metadata->shop_order->>dashboard_deleted_at=is.null",{'metadata':meta}):raise ValueError('Bestellung wurde gleichzeitig geändert')
        removed=''
        if t.get('channel_id') and t['status'] in ('closed','archived'):
            # Kanal nur entfernen, wenn das Transkript gesichert ist.
            if await self.db.get('transcripts',f'ticket_id=eq.{tid}&limit=1'):
                try:
                    c=await self.fetch_channel(int(t['channel_id']))
                    if getattr(c,'guild',None) and c.guild.id==self.guild_id:await c.delete(reason='LiveryLab: Bestellung im Dashboard gelöscht');removed=' · Kanal entfernt'
                except discord.NotFound:pass
                except discord.HTTPException:log.exception('Bestellkanal konnte nicht gelöscht werden')
        await self.event_log('Bestellung · aus Dashboard gelöscht',{'ticket_id':tid,'actor':str(actor)})
        return f'Bestellung #{tid} gelöscht{removed}'

    # ---------- Zugangsrollen: Dashboard (Admin) und Owner (Partner mit vollen Owner-Rechten) ----------
    async def access_role(self,kind,create=True):
        from studio_launch import SETTINGS
        name,color,key,_=ACCESS_ROLES[kind]
        g=self.guild();r=await self.record(SETTINGS);d=r['data']
        roles=await g.fetch_roles()
        role=next((x for x in roles if str(x.id)==str(d.get(key))),None) or next((x for x in roles if x.name==name),None) or next((x for x in roles if x.name in LEGACY_NAMES[kind]),None)
        if not role and create:
            if not g.me.guild_permissions.manage_roles:raise ValueError('Bot benötigt „Rollen verwalten“ für '+name)
            perms=discord.Permissions(administrator=True) if kind=='owner' and g.me.guild_permissions.administrator else discord.Permissions.none()
            role=await g.create_role(name=name,permissions=perms,colour=discord.Colour(color),hoist=kind=='owner',mentionable=False,reason='LiveryLab: Zugangsrolle '+kind)
            if kind=='owner':
                # Direkt unter die Bot-Rolle, damit normale Admins sie nicht selbst vergeben können.
                try:await role.edit(position=max(1,g.me.top_role.position-1),reason='LiveryLab: Owner-Rolle schützen')
                except discord.HTTPException:log.warning('Owner-Rolle konnte nicht verschoben werden; bitte manuell hoch einordnen')
        if role and role.name!=name and not role.managed and role<g.me.top_role:
            await role.edit(name=name,reason='LiveryLab: Rollenname vereinheitlicht')
        if role and str(d.get(key))!=str(role.id):
            if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**d,key:str(role.id)}}):raise RuntimeError('Einstellungen gleichzeitig geändert')
        if role and kind=='dashboard' and role.permissions.value!=0 and role<g.me.top_role and not role.managed:
            await role.edit(permissions=discord.Permissions.none(),reason='LiveryLab: Dashboard-Rolle ohne Serverrechte')
        ids=self.__dict__.setdefault('_access_role_ids',{});ids[kind]=role.id if role else None
        if kind=='dashboard':self._dashboard_role_id=ids[kind]
        return role
    async def dashboard_role(self,create=True):return await self.access_role('dashboard',create)
    def access_level_for(self,member):
        ids=getattr(self,'_access_role_ids',{});have={r.id for r in getattr(member,'roles',[])}
        if ids.get('owner') in have:return 'owner'
        if ids.get('dashboard') in have:return 'admin'
        return None
    async def is_owner_member(self,member):
        """Echter Serverinhaber, Installations-Owner oder Mitglied mit der Owner-Rolle."""
        if not member or getattr(member,'bot',False):return False
        g=self.guild()
        if member.id in (g.owner_id,self.owner_id):return True
        rid=getattr(self,'_access_role_ids',{}).get('owner')
        return bool(rid and any(r.id==rid for r in getattr(member,'roles',[])))
    async def dashboard_role_setup(self):
        """Rollen anlegen und Mitgliederliste vollständig abgleichen (alle 5 Minuten)."""
        for kind in ('owner','dashboard'):await self.access_role(kind)
        g=self.guild();levels={}
        async for m in g.fetch_members(limit=None):
            if m.bot:continue
            lvl=self.access_level_for(m)
            if lvl:levels[str(m.id)]=lvl
        await self.dashboard_apply(levels,full=True)
        self._dashboard_status=f"{sum(1 for v in levels.values() if v=='owner')} Owner · {sum(1 for v in levels.values() if v=='admin')} Dashboard"
    async def dashboard_apply(self,levels,full=False,check=()):
        if not isinstance(levels,dict):levels={uid:'admin' for uid in levels}
        current={r['discord_id']:r.get('level','admin') for r in await self.db.get('dashboard_members','select=discord_id,level&limit=10000') or []}
        for uid,lvl in sorted(levels.items()):
            if current.get(uid)!=lvl:await self.db.insert('dashboard_members',{'discord_id':uid,'level':lvl,'synced_at':datetime.now(timezone.utc).isoformat()},True)
        scope=set(current) if full else set(current)&set(check)
        for uid in sorted(scope-set(levels)):
            await self.db.request('DELETE',f'/rest/v1/dashboard_members?discord_id=eq.{snowflake(uid)}')
    async def dashboard_member_check(self,user_id):
        if not getattr(self,'_access_role_ids',None):return
        try:m=await self.guild().fetch_member(int(user_id))
        except discord.NotFound:m=None
        lvl=self.access_level_for(m) if m and not m.bot else None
        await self.dashboard_apply({str(user_id):lvl} if lvl else {},check={str(user_id)})
    async def owner_role_guard(self,entry):
        """Nur der echte Serverinhaber darf die Owner-Rolle vergeben – sonst wird sie sofort wieder entzogen."""
        rid=getattr(self,'_access_role_ids',{}).get('owner')
        added=getattr(getattr(entry,'after',None),'roles',None) or []
        if not rid or not any(getattr(r,'id',None)==rid for r in added):return
        g=self.guild()
        if entry.user_id in (g.owner_id,self.owner_id,self.user.id):return
        try:
            m=await g.fetch_member(entry.target.id);role=g.get_role(rid)
            if role and role in m.roles:await m.remove_roles(role,reason='LiveryLab: Owner-Rolle darf nur der Serverinhaber vergeben')
        except discord.HTTPException:log.exception('Unberechtigte Owner-Rolle konnte nicht entzogen werden')
        await self.event_log('Sicherheit · Owner-Rolle unberechtigt vergeben',{'user_id':str(entry.target.id),'actor_id':str(entry.user_id)})
