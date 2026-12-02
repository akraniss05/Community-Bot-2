"""Private admin price editor; only released quotes are visible to the customer."""
import re, uuid, asyncio
from decimal import Decimal, ROUND_HALF_UP
from datetime import datetime, timezone
import discord
from studio_i18n import ticket_lang,tr,localize_view
from studio_launch import GUILD, is_shop_ticket, completed_order

def cents(raw):
    value=str(raw).strip().replace(',','.')
    if not re.fullmatch(r'\d{1,5}(?:\.\d{1,2})?',value):raise ValueError('Preis: 0 bis 99.999,99 EUR, maximal zwei Nachkommastellen')
    return int(Decimal(value)*100)
def discount_percent(raw):
    value=str(raw).strip().replace(',','.')
    if not value:return Decimal(0)
    if not re.fullmatch(r'\d{1,3}(?:\.\d{1,2})?',value):raise ValueError('Rabatt: 0 bis 100 Prozent')
    n=Decimal(value)
    if not 0<=n<=100:raise ValueError('Rabatt: 0 bis 100 Prozent')
    return n
def make_offer(base,discount):
    amount=cents(base);pct=discount_percent(discount)
    final=int((Decimal(amount)*(100-pct)/100).quantize(Decimal('1'),rounding=ROUND_HALF_UP))
    return {'base_cents':amount,'discount_percent':str(pct),'final_cents':final}
def euros(n):return f'{n//100},{n%100:02d} €'
def offer_display(offer):
    state={'pending':'Angeboten','accepted':'Vereinbart','declined':'Abgelehnt'}.get(offer.get('state'),'Angeboten')
    return f"{euros(offer['final_cents'])} · {state}"
def price_allowed(member,owner_id,role_id):
    return not member.bot and (member.id==owner_id or member.guild_permissions.administrator or bool(role_id and any(str(r.id)==str(role_id) for r in member.roles)))
def fixed_price(raw):
    return bool(re.fullmatch(r'\d{1,5}(?:[.,]\d{1,2})?\s*€',str(raw).strip()))
def custom_order(order):
    return not order.get('giveaway_id') and (order.get('package_key')=='custom' or order.get('product')=='custom' or not fixed_price(order.get('price','')))
def editable(t):
    return is_shop_ticket(t) and custom_order((t.get('metadata') or {}).get('shop_order',{})) and t['status'] in ('open','claimed') and not completed_order(t) and not (t.get('metadata') or {}).get('shop_order',{}).get('payment_confirmed_at') and not (t.get('metadata') or {}).get('shop_order',{}).get('giveaway_id') and not (t.get('metadata') or {}).get('shop_order',{}).get('started_at') and not (t.get('metadata') or {}).get('shop_order',{}).get('payment_requested_at')
class StudioPricing:
    async def check_price_admin(self,i):
        if i.guild_id!=GUILD or self.guild_id!=GUILD:raise ValueError('Falscher Server')
        # Read current roles from the installation record, not from stale component state.
        from studio_launch import SETTINGS
        settings=await self.record(SETTINGS)
        role_id=settings['data'].get('ticket_team_roles',{}).get('admin')
        member=await self.guild().fetch_member(i.user.id)
        if not price_allowed(member,self.owner_id,role_id) and not (not member.bot and any(r.id in {1576442811249856646} for r in member.roles)):raise ValueError('Nur die Administration darf Preise oder Rabatte festlegen')
    async def check_offer_developer(self,i,t):
        if i.guild_id!=GUILD or self.guild_id!=GUILD or not editable(t):raise ValueError('Angebote sind nur bei offenen Custom-Anfragen möglich')
        member=await self.guild().fetch_member(i.user.id)
        if member.bot or str(member.id)==str(t['user_id']) and member.id!=self.guild().owner_id:raise ValueError('Kunde darf kein eigenes Angebot erstellen')
        if not await self.ticket_admin(member) and (not await self.developer_member(member) or str(member.id)!=str(t['metadata']['shop_order'].get('developer_id'))):raise ValueError('Nur zuständiger Developer oder Administration')
    async def price_menu(self,i,*,ticket_id=None):
        if ticket_id is None:
            rows=await self.db.get('tickets',f'channel_id=eq.{int(i.channel_id)}&status=in.(open,claimed)&limit=2')
            if len(rows)!=1:raise ValueError('Nur in einem eindeutigen offenen Bestellticket möglich')
            ticket_id=rows[0]['id']
        t=await self.interaction_ticket(i,int(ticket_id))
        await self.check_offer_developer(i,t)
        order=t['metadata']['shop_order'];offer=order.get('offer') or {}
        if offer.get('state')=='accepted':raise ValueError('Das Angebot wurde bereits angenommen')
        modal=discord.ui.Modal(title='Give Offer · Custom',timeout=600)
        base=discord.ui.TextInput(label='Preis in EUR',default=euros(offer['base_cents']).split(' ')[0] if offer.get('base_cents') is not None else '',placeholder='25,00',max_length=8)
        scope=discord.ui.TextInput(label='Was ist im Preis enthalten?',style=discord.TextStyle.paragraph,default=offer.get('scope',''),max_length=1000,required=True)
        modal.add_item(base);modal.add_item(scope)
        async def submit(j):
            await j.response.defer(ephemeral=True)
            try:
                if j.user.id!=i.user.id or j.channel_id!=i.channel_id:raise ValueError('Falsches Ticket')
                current=await self.interaction_ticket(j,t['id']);await self.check_offer_developer(j,current)
                discount=await self.coupon_discount(current)
                quote={**make_offer(base.value,discount),'scope':discord.utils.escape_mentions(scope.value.strip()),'delivery_at':None}
                if not quote['scope']:raise ValueError('Bitte Leistungsumfang angeben')
                await self.publish_offer(j,t['id'],quote,offer)
                await j.followup.send('✅ Angebot gesendet. Der Kunde kann annehmen oder ablehnen.',ephemeral=True)
            except Exception as e:await j.followup.send(str(e)[:400],ephemeral=True)
        modal.on_submit=submit
        await i.response.send_modal(modal)
    async def publish_offer(self,i,tid,quote,previous):
        async with self.locks.setdefault(f'ticket-action:{tid}',asyncio.Lock()):
            t=await self.interaction_ticket(i,tid)
            await self.check_offer_developer(i,t)
            meta=dict(t['metadata']);order=dict(meta['shop_order']);old=order.get('offer') or {}
            if old.get('state')=='accepted' or old.get('id')!=previous.get('id') or old.get('state')!=previous.get('state'):raise ValueError('Angebot wurde geändert. Bitte erneut öffnen.')
            if discount_percent(quote['discount_percent'])<discount_percent(await self.coupon_discount(t)):raise ValueError('Rabatt wurde geändert; Angebot erneut öffnen')
            offer={**quote,'id':uuid.uuid4().hex,'state':'pending','created_at':datetime.now(timezone.utc).isoformat()}
            order['offer']=offer;meta['shop_order']=order
            c=await self.channel(t['channel_id']);category=await self.record(t['category_id'],'ticket_categories')
            view=discord.ui.View(timeout=None)
            for label,action,style in [('Annehmen','offer_accept',3),('Ablehnen','offer_decline',4)]:
                view.add_item(discord.ui.Button(label=label,style=discord.ButtonStyle(style),custom_id=f"nova:{action}:{tid}:{offer['id']}"))
            # Persist before making the quote actionable. A failed send is reported, not silently accepted.
            if not await self.db.patch('tickets',f"id=eq.{tid}&status=eq.{t['status']}",{'metadata':meta}):raise ValueError('Ticket gleichzeitig verändert')
            embed=discord.Embed(title='💶 Dein individuelles Angebot',description=f"**{order['package']}**\n\nEndpreis: **{euros(offer['final_cents'])}**\n\nLeistungsumfang: {offer.get('scope','Nicht angegeben')}\n\nBitte bestätige Preis und Umfang. Es wird keine Zahlung ausgelöst.",color=0x8B5CF6)
            lang=ticket_lang(t)
            await c.send(content=f"<@{t['user_id']}>",embed=embed,view=localize_view(view,lang),allowed_mentions=discord.AllowedMentions(users=[discord.Object(id=int(t['user_id']))],roles=False,everyone=False))
            await self.event_log(f'Ticket {tid}: Angebot veröffentlicht',{'ticket_id':tid,'actor':str(i.user.id),'offer_id':offer['id'],'price_cents':offer['final_cents']})
            try:await self.refresh_ticket_card(c,{**t,'metadata':meta},category)
            except Exception:
                import logging
                logging.getLogger('novalab').exception('Angebot veröffentlicht; Bestellübersicht konnte nicht aktualisiert werden')
            await self.order_notify({**t,'metadata':meta},'Ein individuelles Angebot wartet in deinem Bestellticket.')
    async def offer_answer(self,i,action,target):
        if self.guild_id!=GUILD or i.guild_id!=GUILD:raise ValueError('Falscher Server')
        tid,token=target.split(':',1);tid=int(tid)
        await i.response.defer(ephemeral=True)
        async with self.locks.setdefault(f'ticket-action:{tid}',asyncio.Lock()):
            t=await self.interaction_ticket(i,tid)
            if not editable(t) or str(i.user.id)!=t['user_id']:raise ValueError('Nur der Kunde kann dieses Angebot beantworten')
            meta=dict(t['metadata']);order=dict(meta['shop_order']);offer=dict(order.get('offer') or {})
            if offer.get('id')!=token or offer.get('state')!='pending':raise ValueError('Angebot ist nicht mehr aktuell')
            offer['state']='accepted' if action=='offer_accept' else 'declined';offer['answered_at']=datetime.now(timezone.utc).isoformat()
            if action=='offer_accept' and discount_percent(offer.get('discount_percent','0'))<discount_percent(await self.coupon_discount(t)):raise ValueError('Rabatt geändert; bitte neues Angebot anfordern')
            order['offer']=offer;meta['shop_order']=order
            if not await self.db.patch('tickets',f"id=eq.{tid}&status=eq.{t['status']}&metadata->shop_order->offer->>id=eq.{token}&metadata->shop_order->offer->>state=eq.pending",{'metadata':meta}):raise ValueError('Angebot gleichzeitig geändert')
            c=await self.channel(t['channel_id']);category=await self.record(t['category_id'],'ticket_categories')
            await self.event_log('Bestellung · Angebot '+offer['state'],{'ticket_id':tid,'user_id':str(i.user.id),'offer_id':token,'price_cents':offer['final_cents']})
            await i.followup.send(tr('Angebot angenommen.' if action=='offer_accept' else 'Angebot abgelehnt.','de'),ephemeral=True)
            await self.refresh_ticket_card(c,{**t,'metadata':meta},category)
            await c.send(tr(('✅ Angebot angenommen: ' if action=='offer_accept' else '❌ Angebot abgelehnt: ')+euros(offer['final_cents']),ticket_lang(t)),allowed_mentions=discord.AllowedMentions.none())
            await self.order_notify({**t,'metadata':meta},'Dein Angebot wurde angenommen. Noch keine Zahlung erforderlich.' if action=='offer_accept' else 'Dein Angebot wurde abgelehnt. Du kannst im Ticket eine Änderung besprechen.')
