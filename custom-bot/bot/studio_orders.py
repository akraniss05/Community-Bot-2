"""Confirmed payments, safe customer badge and private order summaries."""
import asyncio, logging, re, hashlib
from datetime import datetime, timezone,timedelta
import discord
from studio_launch import GUILD, is_shop_ticket, completed_order
from studio_pricing import cents, euros, fixed_price, custom_order
from features import safe_role
from studio_store_center import customer_label
log=logging.getLogger('novalab')
CUSTOMER=1576442814911225967
ORDERS=1576520875551752204
ADMIN_CATEGORY=1576520872414543882
ADMIN_IDS={1576442811249856646,1576543404811231343}  # Creator access uses actual server ownership, not a legacy role grant.
def paid_order(t):
    return is_shop_ticket(t) and bool((t.get('metadata') or {})['shop_order'].get('payment_confirmed_at'))
def agreed_price(order):
    offer=order.get('offer') or {}
    if offer and (offer.get('state')=='accepted' or custom_order(order)):
        if offer.get('state')!='accepted':raise ValueError('Der Kunde muss das aktuelle Preisangebot annehmen')
        value=offer.get('final_cents')
        if type(value) is not int or not 0<=value<=9999999:raise ValueError('Ungültiger vereinbarter Preis')
        return value
    if custom_order(order):raise ValueError('Custom-Anfrage benötigt ein angenommenes Angebot')
    price=str(order.get('price','')).strip()
    if not re.fullmatch(r'\d{1,5}(?:[.,]\d{1,2})?\s*€',price):raise ValueError('Bitte zuerst einen verbindlichen Preis über /ticket-preis vereinbaren')
    return cents(price.removesuffix('€').strip())
def payment_stamp(order,amount,actor):
    return hashlib.sha256(f"{actor}:{amount}:{(order.get('offer') or {}).get('id') or 'fixed'}:{order.get('payment_method') or ''}:{order.get('payment_requested_at') or ''}".encode()).hexdigest()[:24]
def order_summary(t):
    o=t['metadata']['shop_order']
    if not paid_order(t) or not completed_order(t):raise ValueError('Kein bezahlter, abgeschlossener Auftrag')
    return {'package':o['package'],'price':euros(o['paid_cents']),'customer':str(t['user_id']),'confirmed_by':o['payment_confirmed_by'],'completed_at':o['completed_at']}
def shop_summary_changed(t):
    meta=t.get('metadata') or {};o=meta.get('shop_order') or {};review=meta.get('ticket_review') or {}
    stars=review.get('stars') if review.get('state')!='reset' and review.get('consent') else None
    feedback=str(review.get('feedback') or '')[:1000] if stars and review.get('consent') and review.get('public_feedback') else ''
    signature=hashlib.sha256(repr((stars,feedback)).encode()).hexdigest()
    return not o.get('shop_summary_id') or o.get('shop_summary_review')!=signature
class StudioOrders:
    async def confirm_payment(self,i,t,category,action,token):
        await self.store_owner(i)
        if not is_shop_ticket(t) or t['status'] not in ('open','claimed') or completed_order(t):raise ValueError('Nur offene Bestellungen können bezahlt bestätigt werden')
        if paid_order(t):
            await i.followup.send('Zahlung wurde bereits bestätigt.',ephemeral=True);return
        meta=dict(t.get('metadata') or {});order=dict(meta['shop_order']);amount=agreed_price(order)
        if not order.get('ready_at') or int(order.get('progress',0))!=100:raise ValueError('Zuerst als erledigt markieren')
        if amount and (not order.get('payment_requested_at') or not order.get('payment_method')):raise ValueError('Zuerst die Zahlungsaufforderung erstellen; Zahlung außerhalb Discord prüfen')
        finish=action in ('payment_finish','payment_finish_confirm')
        if action in ('payment','payment_finish'):
            view=discord.ui.View(timeout=None)
            # Bind confirmation to current price/offer, not merely the ticket ID.
            stamp=payment_stamp(order,amount,i.user.id)
            confirm_action='payment_finish_confirm' if finish else 'payment_confirm'
            view.add_item(discord.ui.Button(label='Zahlung & Übergabe bestätigen' if finish else 'Gewinn bestätigen' if order.get('giveaway_id') else 'Zahlung bestätigen',style=discord.ButtonStyle.success,custom_id=f"ll10:ticket_{confirm_action}:{t['id']}:{stamp}"))
            if finish:
                await i.followup.send(f'**{euros(amount)}** tatsächlich erhalten (oder kostenloser Gewinn) und die vereinbarte Leistung vollständig übergeben? Nur dann bestätigen. Danach erhält der Kunde die freiwillige Bewertung und das Ticket wird automatisch geschlossen.',view=view,ephemeral=True);return
            await i.followup.send('Kostenlosen Giveaway-Gewinn bestätigen? Es wird kein Zahlungseingang behauptet und keine Kundenrolle vergeben.' if order.get('giveaway_id') else f'Wurden **{euros(amount)}** tatsächlich bezahlt? Nur nach Prüfung des Zahlungseingangs bestätigen. Die Kundenrolle folgt erst mit dem Kaufabschluss.',view=view,ephemeral=True);return
        expected=payment_stamp(order,amount,i.user.id)
        if token!=expected:raise ValueError('Bestätigung ist abgelaufen oder der Preis hat sich geändert')
        order.setdefault('payment_requested_at',datetime.now(timezone.utc).isoformat())
        order.update(payment_confirmed_at=datetime.now(timezone.utc).isoformat(),payment_confirmed_by=str(i.user.id),paid_cents=amount,customer_role_state='not_applicable' if order.get('giveaway_id') else 'pending')
        if finish:
            cfg=await self.store_settings();order.update(auto_close=True,completed_at=datetime.now(timezone.utc).isoformat(),completed_by=str(i.user.id),support_until=(datetime.now(timezone.utc)+timedelta(days=int(cfg['support_days']))).isoformat())
        meta['shop_order']=order
        if not await self.db.patch('tickets',f"id=eq.{t['id']}&status=eq.{t['status']}&metadata->shop_order->>payment_confirmed_at=is.null",{'metadata':meta}):raise ValueError('Zahlung wurde gleichzeitig bearbeitet')
        current={**t,'metadata':meta}
        await self.event_log('Bestellung · Zahlung bestätigt',{'ticket_id':t['id'],'owner':str(i.user.id),'amount_cents':amount,'method':order.get('payment_method'),'giveaway':bool(order.get('giveaway_id'))})
        await self.order_notify(current,('Kostenloser Gewinn bestätigt.' if order.get('giveaway_id') else f'Dein Zahlungseingang von {euros(amount)} wurde durch den Owner bestätigt.'))
        try:await self.grant_customer_role(current)
        except Exception:log.exception('Kundenrolle wird erneut versucht')
        try:await self.refresh_ticket_card(await self.channel(t['channel_id']),current,category)
        except Exception:log.exception('Ticketkarte konnte nicht aktualisiert werden')
        if finish:
            current=(await self.db.get('tickets',f"id=eq.{t['id']}&limit=1"))[0]
            await self.event_log('Bestellung · Übergabe abgeschlossen',{'ticket_id':t['id'],'actor_id':str(i.user.id),'status':'abgeschlossen'})
            try:await self.ticket_review_prompt(await self.channel(t['channel_id']),current)
            except Exception:log.exception('Bewertungsanfrage wird erneut versucht')
            await self.order_notify(current,'Dein Auftrag ist vollständig abgeschlossen. Vielen Dank für deine Bestellung bei LiveryLab! Du kannst im Bestellticket freiwillig eine Bewertung abgeben.',final=True)
            await i.followup.send('✅ Zahlung und Übergabe bestätigt. Bewertung angefordert; das Ticket schließt automatisch.',ephemeral=True);return
        await i.followup.send('✅ Kostenloser Gewinn bestätigt; nach Übergabe abschließen.' if order.get('giveaway_id') else '✅ Zahlung gespeichert. Nach der Übergabe „Kauf abgeschlossen“ bestätigen – erst dann erhält der Kunde die Kundenrolle.',ephemeral=True)
    async def grant_customer_role(self,t):
        # Kundenrolle erst, wenn der Kauf wirklich abgeschlossen ist: Zahlung bestätigt UND Übergabe/Kaufabschluss gespeichert.
        if not paid_order(t) or not completed_order(t):return
        meta=dict(t['metadata']);o=dict(meta['shop_order'])
        if o.get('customer_role_state')!='pending':return
        g=self.guild();role=next((r for r in await g.fetch_roles() if r.id==CUSTOMER),None)
        if not safe_role(role,g,()) or role.permissions.value!=0:raise ValueError('Kundenrolle fehlt oder besitzt unerwartete Serverrechte')
        # A customer badge must never expose private channels.
        for c in g.channels:
            if c.overwrites_for(role).view_channel is True:
                # The existing customer-support panel is intentionally accessible to customers.
                if c.id==1576706835258548294 and isinstance(c,discord.TextChannel):continue
                raise ValueError('Kundenrolle besitzt unerwartete Kanalzugriffsrechte')
        try:member=await g.fetch_member(int(t['user_id']))
        except discord.NotFound:return
        if member.bot:raise ValueError('Bots erhalten keine Kundenrolle')
        if role not in member.roles:await member.add_roles(role,reason=f'LiveryLab: Zahlung Ticket {t["id"]} bestätigt')
        o['customer_role_state']='granted';meta['shop_order']=o
        if not await self.db.patch('tickets',f"id=eq.{t['id']}&metadata->shop_order->>customer_role_state=eq.pending",{'metadata':meta}):raise RuntimeError('Kundenrolle vergeben; Status gleichzeitig geändert')
        await self.event_log('Bestellung · Kundenrolle vergeben',{'ticket_id':t['id'],'user_id':str(t['user_id'])})
    async def private_orders_channel(self):
        c=await self.channel(str(ORDERS));g=self.guild()
        if not isinstance(c,discord.TextChannel) or c.category_id!=ADMIN_CATEGORY or c.permissions_for(g.default_role).view_channel:raise ValueError('Auftragskanal ist nicht privat')
        for role in await g.fetch_roles():
            if role.is_default() or role.id in ADMIN_IDS or role.permissions.administrator or role in g.me.roles:continue
            if c.permissions_for(role).view_channel:raise ValueError('Auftragskanal ist für eine andere Rolle sichtbar')
        for target,ow in c.overwrites.items():
            if isinstance(target,discord.Member) and target.id not in (g.owner_id,g.me.id) and not target.guild_permissions.administrator and not any(r.id in ADMIN_IDS for r in target.roles) and ow.view_channel is True:raise ValueError('Auftragskanal besitzt unerwarteten Einzelzugriff')
            if isinstance(target,discord.Object) and ow.view_channel is True:raise ValueError('Unbekannter Einzelzugriff im Auftragskanal')
        return c
    async def publish_order_summary(self,t):
        if (t.get('metadata') or {}).get('shop_order',{}).get('shop_number'):return # new orders use one Shop-Logs report
        if t['status'] not in ('closed','archived') or not paid_order(t) or not completed_order(t):return
        meta=dict(t['metadata']);o=dict(meta['shop_order'])
        if o.get('order_summary_id'):return
        c=await self.private_orders_channel();summary=order_summary(t)
        marker=f'LIVERYLAB STUDIOS • Auftrag #{t["id"]}'
        # Recover an earlier send before publishing another copy.
        async for msg in c.history(limit=200):
            if msg.author.id==self.user.id and any(e.footer.text in (marker,marker.replace('LiveryLab','NovaLab').replace('LIVERYLAB','NOVALAB')) for e in msg.embeds):
                o['order_summary_id']=str(msg.id);break
        else:
            if o.get('order_summary_state')=='sending':raise RuntimeError('Vorheriger Versand unklar; Auftrag manuell prüfen')
            o['order_summary_state']='sending';meta['shop_order']=o
            if not await self.db.patch('tickets',f"id=eq.{t['id']}&metadata->shop_order->>order_summary_id=is.null",{'metadata':meta}):raise RuntimeError('Auftrag gleichzeitig geändert')
            embed=discord.Embed(title='📦 Abgeschlossener Auftrag',description='**Kostenloser Giveaway-Gewinn · abgeschlossen**' if o.get('giveaway_id') else '**Zahlung manuell bestätigt · Bestellung abgeschlossen**',color=0x4936A8)
            embed.add_field(name='Leistung',value=str(summary['package'])[:1024],inline=False)
            embed.add_field(name='Gewinnpreis' if o.get('giveaway_id') else 'Bezahlter Preis',value=summary['price'],inline=True)
            embed.add_field(name='Kunde',value=f"<@{summary['customer']}> (ID: {summary['customer']})",inline=False)
            embed.add_field(name='Gewinn bestätigt durch' if o.get('giveaway_id') else 'Zahlung bestätigt durch',value=f"<@{summary['confirmed_by']}>",inline=True)
            embed.add_field(name='Abgeschlossen',value=summary['completed_at'][:40],inline=True)
            transcripts=await self.db.get('transcripts',f"ticket_id=eq.{t['id']}&limit=1")
            detail='Privates Chat-Transkript im Dashboard vorhanden.' if transcripts else 'Kein gespeichertes Chat-Transkript verfügbar (z. B. direkt gelöschter Kanal).'
            embed.add_field(name='Ticketprotokoll',value=f"Ticket #{t['id']} · {detail}",inline=False)
            embed.set_footer(text=marker)
            msg=await c.send(embed=embed,allowed_mentions=discord.AllowedMentions.none())
            o['order_summary_id']=str(msg.id)
        o['order_summary_state']='published';meta['shop_order']=o
        await self.db.patch('tickets',f"id=eq.{t['id']}",{'metadata':meta})
    async def studio_order_finalize(self):
        if self.guild_id!=GUILD:return
        pending=await self.db.get('tickets','metadata->shop_order->>payment_confirmed_at=not.is.null&metadata->shop_order->>completed_at=not.is.null&metadata->shop_order->>customer_role_state=eq.pending&limit=50')
        summaries=await self.db.get('tickets','status=in.(closed,archived)&metadata->shop_order->>payment_confirmed_at=not.is.null&metadata->shop_order->>completed_at=not.is.null&metadata->shop_order->>order_summary_id=is.null&metadata->shop_order->>shop_number=is.null&limit=50')
        for row in {x['id']:x for x in pending+summaries}.values():
            async with self.locks.setdefault(f"ticket-action:{row['id']}",asyncio.Lock()):
                try:
                    t=(await self.db.get('tickets',f"id=eq.{row['id']}&limit=1"))[0]
                    await self.grant_customer_role(t)
                    t=(await self.db.get('tickets',f"id=eq.{row['id']}&limit=1"))[0]
                    await self.publish_order_summary(t)
                except Exception:log.exception('Auftragsabschluss noch nicht vollständig: %s',row['id'])

    async def studio_shop_summary_worker(self):
        if self.guild_id!=GUILD:return
        from studio_launch import SETTINGS
        from studio_logs import CATEGORY,allowed_log_roles
        from studio_store import order_number
        settings=(await self.record(SETTINGS))['data'];cid=settings.get('log_channel_ids',{}).get('shop')
        if not cid:return
        rows=await self.fetch_all('tickets','metadata->shop_order->>shop_number=not.is.null&metadata->shop_order->>completed_at=not.is.null&metadata->shop_order->>payment_confirmed_at=not.is.null&select=id,metadata&order=id')
        rows=[r for r in rows if shop_summary_changed(r)]
        if not rows:return
        c=await self.channel(cid);g=self.guild();allowed=allowed_log_roles('shop',settings)
        if not isinstance(c,discord.TextChannel) or c.category_id!=CATEGORY or c.permissions_for(g.default_role).view_channel:raise ValueError('Shop-Logs nicht privat')
        if any(not r.permissions.administrator and r not in g.me.roles and r.id not in allowed and c.permissions_for(r).view_channel for r in await g.fetch_roles()):raise ValueError('Shop-Logs besitzt unerwartete Rollenrechte')
        if any(ow.view_channel is True and (isinstance(target,discord.Object) or isinstance(target,discord.Member) and target.id not in (g.owner_id,g.me.id) and not target.guild_permissions.administrator) for target,ow in c.overwrites.items()):raise ValueError('Shop-Logs besitzt unerwarteten Einzelzugriff')
        for row in rows:
            async with self.locks.setdefault(f"ticket-action:{row['id']}",asyncio.Lock()):
                try:
                    t=(await self.db.get('tickets',f"id=eq.{row['id']}&limit=1"))[0]
                    if not paid_order(t) or not completed_order(t):continue
                    meta=dict(t['metadata']);o=dict(meta['shop_order']);review=meta.get('ticket_review') or {}
                    stars=review.get('stars') if review.get('state')!='reset' and review.get('consent') else None
                    feedback=str(review.get('feedback') or '')[:1000] if stars and review.get('consent') and review.get('public_feedback') else ''
                    signature=hashlib.sha256(repr((stars,feedback)).encode()).hexdigest()
                    if o.get('shop_summary_id') and o.get('shop_summary_review')==signature:continue
                    marker='LiveryLab Shop • '+order_number(t)
                    embed=discord.Embed(title='📦 Bestellung abgeschlossen',description=f"**{order_number(t)}** · {o['shop_week']} · #{o['shop_number']:03d}",color=0x8B5CF6)
                    embed.add_field(name='Kundennummer',value=customer_label(o,t['user_id']),inline=True)
                    embed.add_field(name='Discord-Username',value=discord.utils.escape_mentions(o.get('customer_username') or 'Nicht gespeichert')+f"\n<@{t['user_id']}> · {t['user_id']}",inline=False)
                    embed.add_field(name='Produkt',value=o['package'][:1000],inline=True)
                    embed.add_field(name='Gesamtpreis',value=euros(o['paid_cents']),inline=True)
                    embed.add_field(name='Zahlung',value='Kostenloser Gewinn' if o.get('giveaway_id') else 'Bestätigt',inline=True)
                    embed.add_field(name='Entwickler',value=f"<@{o['developer_id']}>" if o.get('developer_id') else 'Nicht zugewiesen',inline=True)
                    embed.add_field(name='Bewertung',value=('⭐'*int(stars)+f' · {stars}/5') if stars in range(1,6) else 'Noch keine Bewertung',inline=False)
                    if feedback:embed.add_field(name='Review',value=discord.utils.escape_mentions(feedback),inline=False)
                    embed.add_field(name='Abgeschlossen',value=o['completed_at'][:40],inline=False)
                    embed.set_footer(text=marker)
                    msg=None
                    if o.get('shop_summary_id'):
                        try:msg=await c.fetch_message(int(o['shop_summary_id']))
                        except discord.NotFound:pass
                    if msg is None:
                        async for candidate in c.history(limit=200):
                            if candidate.author.id==self.user.id and any(e.footer.text in (marker,marker.replace('LiveryLab','NovaLab').replace('LIVERYLAB','NOVALAB')) for e in candidate.embeds):msg=candidate;break
                    if msg:
                        if msg.author.id!=self.user.id or not any(e.footer.text in (marker,marker.replace('LiveryLab','NovaLab').replace('LIVERYLAB','NOVALAB')) for e in msg.embeds):raise ValueError('Fremder Shop-Bericht')
                        await msg.edit(embed=embed,allowed_mentions=discord.AllowedMentions.none())
                    else:
                        if o.get('shop_summary_state')=='sending':raise RuntimeError('Versandstatus unklar; keine doppelte Meldung')
                        o['shop_summary_state']='sending';meta['shop_order']=o
                        if not await self.db.patch('tickets',f"id=eq.{t['id']}",{'metadata':meta}):raise RuntimeError('Auftrag geändert')
                        msg=await c.send(embed=embed,allowed_mentions=discord.AllowedMentions.none())
                    o.update(shop_summary_id=str(msg.id),shop_summary_state='sent',shop_summary_review=signature);meta['shop_order']=o
                    await self.db.patch('tickets',f"id=eq.{t['id']}",{'metadata':meta})
                except Exception:log.exception('Shop-Abschlussbericht ausstehend: %s',row['id'])
