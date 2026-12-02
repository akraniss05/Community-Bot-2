"""Personal discounts and referral codes. Never change an accepted quote."""
import asyncio,secrets,uuid,re
from datetime import datetime,timezone,timedelta
import discord
from studio_launch import GUILD,SETTINGS,completed_order
from studio_pricing import editable,discount_percent,euros
from studio_store import info
COUPON='studio_coupon_v1'
REFERRAL='studio_referral_v1'
REFERRAL_USE='studio_referral_use_v1'
def now():return datetime.now(timezone.utc)
def valid_code(raw):
    code=raw.strip().upper()
    if not re.fullmatch(r'[A-Z0-9-]{8,40}',code):raise ValueError('Ungültiger Code')
    return code
def record_key(kind,value):return str(uuid.uuid5(uuid.NAMESPACE_URL,'novalab:'+kind+':'+str(value)))
def coupon_eligible(d,uid,tid):
    return d.get('type')==COUPON and d.get('user_id')==str(uid) and d.get('state') in ('available','reserved') and (d.get('state')=='available' or d.get('ticket_id')==int(tid)) and datetime.fromisoformat(d['expires_at'])>now()
class StudioStoreMarketing:
    async def coupon_create(self,i,kunde,percent,days):
        await self.store_owner(i)
        if kunde.bot or not 1<=percent<=90 or not 1<=days<=365:raise ValueError('Rabatt 1–90 %, Gültigkeit 1–365 Tage')
        code='NOVA-R-'+secrets.token_hex(8).upper()
        data={'type':COUPON,'code':code,'user_id':str(kunde.id),'discount':percent,'expires_at':(now()+timedelta(days=days)).isoformat(),'state':'available','created_by':str(i.user.id)}
        await self.db.insert('records',{'id':record_key(COUPON,code),'kind':'modules','name':'Persönlicher Rabattcode','data':data})
        await self.event_log('Gutschein erstellt',{'actor_id':str(i.user.id),'user_id':str(kunde.id)})
        delivered=True
        try:await kunde.send(f'🎁 Dein persönlicher LiveryLab-Rabatt: **{percent} %**. Code: `{code}` · gültig bis {data["expires_at"][:10]}. In einem offenen Bestellticket mit /coupon use einlösen. Nicht mit anderen Rabatten kombinierbar.')
        except discord.HTTPException:delivered=False
        await i.followup.send(f'Code: `{code}` · {percent} % · '+('DM gesendet' if delivered else 'DM nicht zustellbar; bitte privat weitergeben'),ephemeral=True)
    async def coupon_use(self,i,code):
        t=await self.store_ticket(i)
        if str(i.user.id)!=str(t['user_id']):raise ValueError('Nur der Kunde der Bestellung darf einen Gutschein verwenden')
        code=valid_code(code)
        async with self.locks.setdefault(f"ticket-action:{t['id']}",asyncio.Lock()):
            t=await self.store_ticket(i);o=info(t)
            if not editable(t) or (o.get('offer') or {}).get('state')=='accepted':raise ValueError('Gutschein vor verbindlicher Angebotsannahme verwenden')
            existing=o.get('coupon_id')
            rid=record_key(COUPON,code)
            if existing and existing!=rid:raise ValueError('Pro Auftrag ist nur ein Gutschein erlaubt')
            async with self.locks.setdefault('coupon:'+rid,asyncio.Lock()):
                rows=await self.db.get('records',f'id=eq.{rid}&kind=eq.modules&limit=1')
                if not rows or not coupon_eligible(rows[0]['data'],i.user.id,t['id']):raise ValueError('Code ungültig, abgelaufen oder bereits anderweitig verwendet')
                r=rows[0];d=r['data']
                if d['state']=='available' and not await self.db.patch('records',f"id=eq.{rid}&version=eq.{r['version']}",{'data':{**d,'state':'reserved','ticket_id':t['id']}}):raise ValueError('Gutschein gleichzeitig verwendet')
                # A pending offer is invalidated before a new quote can incorporate the discount.
                updated={**o,'coupon_id':rid}
                if (o.get('offer') or {}).get('state')=='pending':updated['offer']={**o['offer'],'state':'declined'}
                await self.order_update(t,updated)
        await self.event_log('Gutschein reserviert',{'user_id':str(i.user.id),'ticket_id':t['id']})
        await i.followup.send(f'✅ {d["discount"]} % für diesen Auftrag reserviert. Die Administration muss ein neues Angebot erstellen. Keine automatische Preisänderung.',ephemeral=True)
    async def coupon_discount(self,t):
        o=info(t);rid=o.get('coupon_id')
        if rid:
            rows=await self.db.get('records',f'id=eq.{str(uuid.UUID(rid))}&kind=eq.modules&limit=1')
            if not rows or not coupon_eligible(rows[0]['data'],t['user_id'],t['id']) or rows[0]['data'].get('state')!='reserved':raise ValueError('Reservierter Gutschein abgelaufen oder ungültig; Owner muss ihn prüfen')
            return str(rows[0]['data']['discount'])
        cfg=await self.store_settings();rate=int(cfg.get('return_discount',0))
        if rate:
            history=await self.store_orders(uid=t['user_id'])
            if any(x['id']!=t['id'] and completed_order(x) and int(info(x).get('paid_cents',0))>0 for x in history):return str(rate)
        return '0'
    async def referral_code(self,i):
        if i.guild_id!=GUILD or i.user.bot:raise ValueError('Nur Mitglieder')
        from studio_verify import MEMBER
        if MEMBER not in {r.id for r in i.user.roles}:raise ValueError('Bitte zuerst verifizieren')
        rid=record_key(REFERRAL,i.user.id)
        async with self.locks.setdefault('referral:'+rid,asyncio.Lock()):
            rows=await self.db.get('records',f'id=eq.{rid}&limit=1')
            if rows:d=rows[0]['data']
            else:
                d={'type':REFERRAL,'user_id':str(i.user.id),'code':'NOVA-F-'+secrets.token_hex(8).upper()}
                await self.db.insert('records',{'id':rid,'kind':'modules','name':'Empfehlungscode','data':d})
        await i.followup.send(f'Dein persönlicher Empfehlungscode: `{d["code"]}`\nNeue Kunden können dich mit /referral use empfehlen. Keine automatische Auszahlung; eventuelle Rabatte entscheidet der Owner.',ephemeral=True)
    async def referral_use(self,i,code):
        if i.guild_id!=GUILD or i.user.bot:raise ValueError('Nur Mitglieder')
        from studio_verify import MEMBER
        if MEMBER not in {r.id for r in i.user.roles}:raise ValueError('Bitte zuerst verifizieren')
        code=valid_code(code);uid=str(i.user.id);rid=record_key(REFERRAL_USE,uid)
        async with self.locks.setdefault('referral-use:'+uid,asyncio.Lock()):
            if await self.db.get('records',f'id=eq.{rid}&limit=1'):raise ValueError('Empfehlung bereits gespeichert')
            if any(int(info(t).get('paid_cents',0))>0 for t in await self.store_orders(uid=uid)):raise ValueError('Nur vor der ersten bestätigten Zahlung')
            rows=await self.db.get('records',f'kind=eq.modules&data->>type=eq.{REFERRAL}&data->>code=eq.{code}&limit=2')
            if len(rows)!=1 or rows[0]['data']['user_id']==uid:raise ValueError('Ungültiger Empfehlungscode oder eigene Empfehlung')
            await self.db.insert('records',{'id':rid,'kind':'modules','name':'Empfehlung registriert','data':{'type':REFERRAL_USE,'customer_id':uid,'referrer_id':rows[0]['data']['user_id'],'created_at':now().isoformat()}})
        await i.followup.send('✅ Empfehlung gespeichert.',ephemeral=True)
    async def referral_stats(self,i):
        await self.store_owner(i)
        rows=await self.fetch_all('records',f'kind=eq.modules&data->>type=eq.{REFERRAL_USE}&order=id')
        counts={}
        for r in rows:
            uid=r['data']['referrer_id'];counts[uid]=counts.get(uid,0)+1
        await i.followup.send(('**Empfehlungen**\n'+'\n'.join(f'<@{u}> · {n}' for u,n in sorted(counts.items(),key=lambda x:-x[1])))[:1900],ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
    async def loyalty_settings(self,i,percent):
        await self.store_owner(i)
        async with self.locks.setdefault('store:admission',asyncio.Lock()):
            r=await self.record(SETTINGS);cfg=await self.store_settings();cfg['return_discount']=percent
            if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**r['data'],'store_v1':cfg}}):raise ValueError('Einstellungen gleichzeitig geändert')
        await i.followup.send(f'Stammkundenrabatt: {percent} %. Gilt bei neuen Angeboten nach einem abgeschlossenen bezahlten Auftrag; keine Rabattstapelung.',ephemeral=True)

    async def coupon_clear(self,i):
        t=await self.store_ticket(i)
        if str(i.user.id)!=str(t['user_id']):await self.store_owner(i)
        async with self.locks.setdefault(f"ticket-action:{t['id']}",asyncio.Lock()):
            t=await self.store_ticket(i);o=info(t)
            if not editable(t) or (o.get('offer') or {}).get('state')=='accepted':raise ValueError('Angenommene Angebote bleiben unverändert')
            rid=o.get('coupon_id')
            if not rid:raise ValueError('Kein Gutschein reserviert')
            async with self.locks.setdefault('coupon:'+rid,asyncio.Lock()):
                rows=await self.db.get('records',f'id=eq.{str(uuid.UUID(rid))}&kind=eq.modules&limit=1')
                if rows:
                    r=rows[0];d=r['data']
                    if d.get('type')!=COUPON or d.get('ticket_id')!=t['id'] or d.get('user_id')!=str(t['user_id']):raise ValueError('Gutschein-Zuordnung ungültig')
                    if d.get('state')!='revoked' and not await self.db.patch('records',f"id=eq.{rid}&version=eq.{r['version']}",{'data':{**d,'state':'revoked'}}):raise ValueError('Gutschein gleichzeitig geändert')
                updated={**o};updated.pop('coupon_id',None)
                if (o.get('offer') or {}).get('state')=='pending':updated['offer']={**o['offer'],'state':'declined'}
                await self.order_update(t,updated)
        await i.followup.send('Gutschein entfernt und endgültig entwertet. Ein neues Angebot kann erstellt werden.',ephemeral=True)
