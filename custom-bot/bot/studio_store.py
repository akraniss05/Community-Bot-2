"""Order lifecycle on existing ticket records. No payment processing or public financial data."""
import asyncio,logging,re
from datetime import datetime,timezone,timedelta
from zoneinfo import ZoneInfo
import discord
from studio_i18n import tr,ticket_lang,localize_embed,localize_view
from studio_launch import GUILD,SETTINGS,is_shop_ticket,completed_order,record_id
from studio_orders import paid_order,agreed_price
from studio_pricing import fixed_price,custom_order
from studio_pricing import euros,cents
from studio_shop import PRODUCTS,order_product
from studio_roles import DEV,DEV_TEAM
from studio_store_center import customer_label,deleted
log=logging.getLogger('novalab')
def now():return datetime.now(timezone.utc)
def order_number(t):return f"NOVA-{int(t['id']):04d}"
def parse_support_customer_number(value):
    number=str(value).strip().upper()
    if not re.fullmatch(r'(?:[0-9]{15,22}|LL-[0-9]{5,20})',number):
        raise ValueError('Bitte die Kundennummer aus deiner Bestellung eingeben, nicht die NOVA-Bestellnummer.')
    return number

def info(t):return (t.get('metadata') or {}).get('shop_order') or {}
def progress(t):
    o=info(t)
    return 100 if completed_order(t) or paid_order(t) else max(0,min(100,int(o.get('progress',0))))
PHASES={'queued':'In Warteschlange','development':'In Entwicklung','waiting':'Warte auf Rückmeldung','testing':'Testphase','ready':'Fertiggestellt · Abnahme'}
PHASE_COLORS={'queued':0x6366F1,'development':0x8B5CF6,'waiting':0xF59E0B,'testing':0x38BDF8,'ready':0x22C55E}
def queue_positions(rows):
    groups={}
    for t in rows:
        uid=info(t).get('developer_id')
        if uid and t['status'] in ('open','claimed') and not completed_order(t):groups.setdefault(str(uid),[]).append(t)
    return {t['id']:n for group in groups.values() for n,t in enumerate(sorted(group,key=lambda t:(info(t).get('developer_assigned_at') or '',int(t['id']))),1)}
def stage(t):
    o=info(t)
    if completed_order(t):return 'Abgeschlossen · übergeben'
    if t['status'] in ('closed','archived'):return 'Geschlossen · nicht abgeschlossen'
    if paid_order(t):return 'Gewinn bestätigt · Übergabe' if o.get('giveaway_id') else 'Zahlung bestätigt · Übergabe'
    if o.get('payment_requested_at'):return 'Zahlung ausstehend'
    if o.get('phase') in PHASES:return PHASES[o['phase']]
    if progress(t)==100:return 'Fertig · Vorschau / Abnahme'
    if o.get('development_status')=='paused':return 'Pausiert'
    if o.get('development_status')=='waiting':return 'Wartet auf Kunden'
    if progress(t)>0 or o.get('started_at'):return 'In Entwicklung'
    if (o.get('offer') or {}).get('state')=='accepted' or o.get('giveaway_id'):return 'Angenommen · Warteschlange'
    if (o.get('offer') or {}).get('state')=='pending':return 'Angebot ausstehend'
    return 'Neue Anfrage'
def bar(value):
    filled=max(0,min(8,int(value)*8//100))
    return '🟪'*filled+'⬛'*(8-filled)
def order_color(t):
    o=info(t)
    if completed_order(t) or paid_order(t):return 0x22C55E
    if o.get('payment_requested_at'):return 0xF59E0B
    return PHASE_COLORS.get(o.get('phase'),0x8B5CF6)
def payment_label(t):
    o=info(t)
    return '🎁 Kostenlos' if o.get('giveaway_id') else '🟢 Bestätigt' if paid_order(t) else '🟠 Ausstehend' if o.get('payment_requested_at') else '⚪ Noch nicht fällig'
def queue_label(t):
    o=info(t)
    if completed_order(t) or t['status'] in ('closed','archived'):return 'Abgeschlossen / nicht aktiv'
    if not o.get('developer_id'):return 'Noch kein Entwickler zugewiesen'
    return f"Platz **#{o['developer_queue_position']}**" if o.get('developer_queue_position') else 'Wird berechnet'
def customer_buttons(t):
    tid=t['id'];o=info(t)
    active=t['status'] in ('open','claimed') and not completed_order(t)
    if not active:return []
    if not o.get('developer_id'):
        return [discord.ui.Button(label='Auftrag übernehmen',emoji='🛠️',style=discord.ButtonStyle.primary,custom_id=f'll10:order_work:{tid}:open')]
    can_finish=not custom_order(o) or (o.get('offer') or {}).get('state')=='accepted'
    buttons=[]
    if not can_finish:
        buttons.append(discord.ui.Button(label='Angebot erstellen',emoji='💶',style=discord.ButtonStyle.primary,custom_id=f'll10:order_work:{tid}:offer'))
    for label,emoji,action,style,disabled in [
        ('Auftrag fertiggestellt','✅','ready',3,not can_finish or bool(o.get('ready_at')) or paid_order(t)),
        ('Geld anfordern','💳','request',1,not o.get('ready_at') or bool(o.get('payment_requested_at')) or paid_order(t)),
        ('Geld erhalten','💰','money',3,not o.get('payment_requested_at') or paid_order(t)),
        ('Übergabe & Abschluss','📦','deliver',3,not paid_order(t)),
        ('Ticket schließen','🔒','close',4,paid_order(t) and not completed_order(t))]:
        buttons.append(discord.ui.Button(label=label,emoji=emoji,style=discord.ButtonStyle(style),custom_id=f'll10:order_dev:{tid}:{action}',disabled=disabled))
    return buttons
def overview_text(t,title):
    o=info(t);lang=ticket_lang(t);who=f"<@{t['user_id']}>" if t.get('user_id') else '—'
    username=discord.utils.escape_markdown(discord.utils.escape_mentions(str(o.get('customer_username') or '')))[:100]
    fields=[('🛍️ Produkt',tr(str(o.get('package','—')),lang)),('👤 Bestellt von',(username+' · ' if username else '')+who),('🪪 Kundennummer',customer_label(o,t.get('user_id'))),('💎 Gesamtpreis',tr(displayed_price(t),lang)),('🛠️ Entwickler',f"<@{o['developer_id']}>" if o.get('developer_id') else tr('Noch nicht zugewiesen',lang)),('💳 Zahlung',tr(payment_label(t),lang))]
    text='## 📦 LIVERYLAB | '+tr(title,lang)+'\n-# '+order_number(t)+'\n\n'+'\n\n'.join('**'+tr(label,lang)+'**\n'+value for label,value in fields)
    answers=(t.get('metadata') or {}).get('ticket_answers',[])
    if answers:text+='\n\n**💬 '+tr('Dein Wunsch',lang)+'**\n'+discord.utils.escape_mentions(str(answers[0][1]))[:500]
    return text
def order_layout(t,ping=None):
    v=discord.ui.LayoutView(timeout=None)
    text=overview_text(t,'BESTELLUNG')
    if ping:text=ping+'\n'+text
    parts=[discord.ui.TextDisplay(text)]
    buttons=customer_buttons(t)
    if buttons:
        parts.append(discord.ui.Separator())
        parts.append(discord.ui.TextDisplay('-# Auftragsaktionen · nur zuständiges Team / Owner'))
        for offset in range(0,len(buttons),2):parts.append(discord.ui.ActionRow(*buttons[offset:offset+2]))
    v.add_item(discord.ui.Container(*parts,accent_colour=0x4936A8))
    return v
def order_dm_layout(t,title,text):
    v=discord.ui.LayoutView(timeout=None)
    parts=[discord.ui.TextDisplay(overview_text(t,title)),discord.ui.Separator(),discord.ui.TextDisplay(tr(str(text)[:1000],ticket_lang(t)))]
    if t.get('channel_id'):parts.append(discord.ui.ActionRow(discord.ui.Button(label=tr('Bestellung öffnen',ticket_lang(t)),emoji='📦',url=f"https://discord.com/channels/{GUILD}/{t['channel_id']}")))
    v.add_item(discord.ui.Container(*parts,accent_colour=0x4936A8))
    return v
def week_key(at=None):
    year,week,_=(at or now()).astimezone(ZoneInfo('Europe/Berlin')).isocalendar()
    return f'{year}-W{week:02d}'
def next_weekly_number(previous,week):
    return int(previous.get('number',0))+1 if previous.get('week')==week else 1
def shop_channel_name(number):return f'shop-bestellung-{int(number):03d}'
TICKET_NAME_PREFIXES={
    record_id(10):'support-allgemein',
    record_id(11):'bestellung-discord-server',
    record_id(12):'bestellung-discord-bot',
    record_id(13):'bestellung-website',
    record_id(14):'support-technik',
    record_id(15):'bestellung-custom',
    record_id(16):'support-beschwerde',
    record_id(17):'support-partnerschaft',
    record_id(71):'kunden-support',
    '58e5a561-e3fc-4819-9c63-244193997694':'support-management',
}
def ticket_name_prefix(category):
    return TICKET_NAME_PREFIXES.get(str(category),'support-sonstiges')
def typed_ticket_name(prefix,number):
    if prefix not in set(TICKET_NAME_PREFIXES.values())|{'support-sonstiges'}:raise ValueError('Ungültiger Ticketname')
    return f'{prefix}-{int(number)}'
def is_ticket_channel_name(name):
    return str(name).startswith(('ticket-','shop-bestellung-','bestellung-','support-','kunden-support-')) and str(name).rsplit('-',1)[-1].isdigit()

def date_value(value):
    try:return f"<t:{int(datetime.fromisoformat(value).timestamp())}:D>"
    except (ValueError,TypeError):return 'Noch nicht vereinbart'
def delivery_date(value):
    if not value:return None
    try:
        dt=datetime.strptime(value,'%Y-%m-%d').replace(hour=18,tzinfo=ZoneInfo('Europe/Berlin'))
    except ValueError:raise ValueError('Datum bitte als JJJJ-MM-TT eingeben')
    if dt.date()<now().astimezone(ZoneInfo('Europe/Berlin')).date():raise ValueError('Lieferdatum liegt in der Vergangenheit')
    return dt.isoformat()
GIFT_CARD_METHOD='Gift Card'
def gift_card_method(value=''):
    if str(value or '').strip().casefold() not in ('','gift card','giftcard'):
        raise ValueError('Nur Gift Card wird für neue Zahlungen akzeptiert')
    return GIFT_CARD_METHOD

def store_config(settings):
    return {'state':'open','capacity':10,'disabled':[],'prices':{},'payment_days':7,'support_days':30,**settings.get('store_v1',{}),'methods':[GIFT_CARD_METHOD]}
def displayed_price(t):
    o=info(t);offer=o.get('offer') or {}
    if paid_order(t):return euros(o['paid_cents'])
    if offer.get('state')=='accepted':return euros(offer['final_cents'])
    if custom_order(o):
        return euros(offer['final_cents'])+' · Angebot offen' if offer.get('state')=='pending' else 'Auf Anfrage'
    return str(o.get('price','Auf Anfrage'))
def order_card(t):
    o=info(t);lang=ticket_lang(t)
    who=f"<@{t['user_id']}>" if t.get('user_id') else '—'
    username=discord.utils.escape_markdown(discord.utils.escape_mentions(str(o.get('customer_username') or '')))[:100]
    e=discord.Embed(title=tr('📦 LiveryLab Studios – Bestellung',lang),description=f"**{order_number(t)}**",color=0x4936A8)
    for name,value in [('Produkt',tr(str(o.get('package','—')),lang)),('Bestellt von',(username+' · ' if username else '')+who),('Kundennummer',str(t.get('user_id','—'))),('Gesamtpreis',tr(displayed_price(t),lang)),('Entwickler',f"<@{o['developer_id']}>" if o.get('developer_id') else tr('Noch nicht zugewiesen',lang)),('Zahlung',tr(payment_label(t),lang))]:
        e.add_field(name=tr(name,lang),value=value,inline=False)
    answers=(t.get('metadata') or {}).get('ticket_answers',[])
    if answers:e.add_field(name=tr('Dein Wunsch',lang),value=discord.utils.escape_mentions(str(answers[0][1]))[:500],inline=False)
    return e
class StudioStore:
    async def reserve_ticket_channel_number(self,category):
        prefix=ticket_name_prefix(category)
        # Separate durable sequence per ticket kind, with compare-and-swap.
        # Internal order numbers and the existing weekly order counter are unchanged.
        for attempt in range(10):
            r=await self.record(SETTINGS);d=r['data']
            counters=dict(d.get('ticket_channel_counters_v1') or {})
            number=int(counters.get(prefix,0))+1
            existing={c.name for c in self.guild().text_channels}
            while typed_ticket_name(prefix,number) in existing:number+=1
            counters[prefix]=number
            if await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**d,'ticket_channel_counters_v1':counters}}):
                return prefix,number
            await asyncio.sleep(.05*(attempt+1))
        raise RuntimeError('Ticket-Kanalnummer konnte nicht reserviert werden')
    async def reserve_shop_number(self):
        # Called under store:admission lock; compare-and-swap also protects persisted counters.
        for attempt in range(5):
            r=await self.record(SETTINGS);d=r['data'];week=week_key()
            number=next_weekly_number(d.get('shop_weekly_counter',{}),week)
            if await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**d,'shop_weekly_counter':{'week':week,'number':number}}}):return week,number
        raise RuntimeError('Bestellnummer konnte nicht reserviert werden; bitte erneut versuchen')
    async def store_settings(self):
        return store_config((await self.record(SETTINGS))['data'])
    async def store_orders(self,active=False,uid=None):
        q='metadata->shop_order->>source=eq.price_panel&order=id'
        if active:q+='&status=in.(opening,open,claimed)'
        if uid is not None:q+=f'&user_id=eq.{int(uid)}'
        return [t for t in await self.fetch_all('tickets',q) if is_shop_ticket(t) and not deleted(t)]
    async def store_admit(self,category,package,giveaway_id):
        if giveaway_id:return package
        cfg=await self.store_settings();key=order_product(category,package)
        if cfg['state']!='open':raise ValueError('Der Store nimmt momentan keine neuen Bestellungen an')
        if key in cfg['disabled']:raise ValueError('Dieses Produkt ist momentan deaktiviert')
        rows=await self.store_orders(True)
        if len([t for t in rows if not completed_order(t)])>=int(cfg['capacity']):raise ValueError('Alle Bestellplätze sind belegt')
        price=cfg['prices'].get(key+':'+package['key'],package['price'])
        if package['key']=='custom' or not fixed_price(price):return {**package,'key':'custom','price':'Noch nicht vereinbart'}
        return {**package,'price':price}
    async def store_owner(self,i):
        if i.guild_id!=GUILD or i.user.bot or not await self.is_owner_member(i.user):raise ValueError('Nur der Owner (Serverinhaber oder Owner-Rolle) darf diese Aktion ausführen')
    async def shop_developer_roles(self):
        d=(await self.record(SETTINGS))['data'];r=d.get('studio_rank_ids',{})
        ids={DEV,DEV_TEAM,*[int(r[k]) for k in ('Trial Developer','Head Developer') if r.get(k)]}
        return [role for role in await self.guild().fetch_roles() if role.id in ids and not role.is_default() and not role.managed]
    async def developer_member(self,member):
        return not member.bot and (await self.ticket_admin(member) or bool({r.id for r in member.roles}&{r.id for r in await self.shop_developer_roles()}))
    async def validate_customer_support(self,i,reference,problem):
        if self.guild_id!=GUILD or i.guild_id!=GUILD or i.user.bot:raise ValueError('Nur auf dem LiveryLab-Server verfügbar')
        number=parse_support_customer_number(reference)
        problem=str(problem).strip()
        if not 5<=len(problem)<=1500:raise ValueError('Bitte beschreibe dein Anliegen mit 5–1500 Zeichen.')
        rows=await self.store_orders(uid=i.user.id)
        matches=[t for t in rows if str(t['user_id'])==str(i.user.id) and is_shop_ticket(t) and not deleted(t)
                 and customer_label(info(t),t['user_id'])==number
                 and (t['status'] in ('open','claimed') or completed_order(t)) and t.get('channel_id')]
        if not matches:
            raise ValueError('Keine passende eigene Kundenbestellung gefunden. Prüfe die Kundennummer auf deiner Bestellkarte.')
        return matches,problem

    async def customer_lookup_roles(self):
        # Only the existing customer-support team may use the lookup.
        category=await self.record(record_id(71),'ticket_categories')
        allowed={'1576442811249856646','1576543404811231343','1576543397647224872','1576442814101721168','1576578906281087206','1576578900820103278'}
        return allowed & set(map(str,category['data'].get('support_roles',[])))

    async def customer_lookup_access(self,i):
        if self.guild_id!=GUILD or i.guild_id!=GUILD or i.user.bot:
            raise ValueError('Keine Berechtigung')
        member=await self.guild().fetch_member(i.user.id)
        if member.bot or not (member.id in (self.guild().owner_id,self.owner_id) or set(str(r.id) for r in member.roles)&await self.customer_lookup_roles()):
            raise ValueError('Nur das zuständige Supportteam darf Kundenbestellungen einsehen.')
        channel=await self.channel(i.channel_id)
        if not isinstance(channel,discord.TextChannel) or channel.id!=1576520875551752204 or not channel.permissions_for(member).view_channel:
            raise ValueError('Bitte die Kundensuche im Auftragskanal verwenden.')

    async def studio_customer_lookup_setup(self):
        if self.guild_id!=GUILD:return
        g=self.guild()
        c=await self.channel('1576520875551752204')
        if not isinstance(c,discord.TextChannel) or c.permissions_for(g.default_role).view_channel:
            raise ValueError('Auftragskanal muss privat sein')
        ids=await self.customer_lookup_roles()
        roles=[r for r in await g.fetch_roles() if str(r.id) in ids and not r.is_default()]
        if not roles:raise ValueError('Keine Supportrollen für Kundensuche vorhanden')
        # Preserve existing channel permissions and grant only access to the authorized support roles.
        for role in roles:
            ow=c.overwrites_for(role)
            if ow.view_channel is not True or ow.read_message_history is not True:
                ow.view_channel=True;ow.read_message_history=True
                await c.set_permissions(role,overwrite=ow,reason='LiveryLab Kundensuche')
        if getattr(self,'_customer_lookup_panel_channel',None)==c.id:return
        e=discord.Embed(title='🔎 LiveryLab | Kundenübersicht',description='Gib die Kundennummer aus dem Kunden-Support-Ticket ein. Du erhältst eine private Übersicht über die zugehörigen Bestellungen, Leistungen und den Bearbeitungsstatus.\n\nNur für das zuständige Supportteam. Ergebnisse werden nicht öffentlich im Chat gespeichert.',color=0x4936A8)
        v=discord.ui.View(timeout=None)
        v.add_item(discord.ui.Button(label='Kunden suchen',emoji='🔎',style=discord.ButtonStyle.primary,custom_id='ll10:customer_lookup:open'))
        async for msg in c.history(limit=50):
            if msg.author.id==self.user.id and any(getattr(x,'custom_id',None)=='ll10:customer_lookup:open' for row in msg.components for x in getattr(row,'children',[])):
                await msg.edit(embed=e,view=v,allowed_mentions=discord.AllowedMentions.none());break
        else:await c.send(embed=e,view=v,allowed_mentions=discord.AllowedMentions.none())
        # Retire only the old bot-owned lookup controls, not the channel or other messages.
        for old in g.text_channels:
            if old.id==c.id or old.category_id!=1576520863522488401 or old.topic!='LiveryLab | Interne Kundensuche':continue
            try:
                async for msg in old.history(limit=50):
                    if msg.author.id==self.user.id and any(getattr(x,'custom_id',None)=='ll10:customer_lookup:open' for row in msg.components for x in getattr(row,'children',[])):
                        await msg.edit(embed=discord.Embed(title='Kundensuche verschoben',description=f'Das neue Bestellpanel befindet sich in {c.mention}.',color=0x4936A8),view=None)
            except discord.HTTPException:log.warning('Altes Kundensuchpanel konnte nicht deaktiviert werden')
        self._customer_lookup_panel_channel=c.id

    async def customer_lookup_form(self,i):
        await self.customer_lookup_access(i)
        modal=discord.ui.Modal(title='LiveryLab | Kundensuche',timeout=300)
        number=discord.ui.TextInput(label='Kundennummer',placeholder='Nummer aus der Bestellung',max_length=24,required=True)
        modal.add_item(number)
        async def submit(j):
            await j.response.defer(ephemeral=True)
            try:
                await self.customer_lookup_access(j)
                n=parse_support_customer_number(number.value)
                if n.isdecimal():
                    rows=await self.store_orders(uid=int(n))
                else:
                    rows=await self.fetch_all('tickets',f'metadata->shop_order->>customer_number=eq.{n}&metadata->shop_order->>source=eq.price_panel&order=id')
                rows=[t for t in rows if is_shop_ticket(t) and not deleted(t) and customer_label(info(t),t['user_id'])==n]
                users={str(t['user_id']) for t in rows}
                if len(users)>1:raise ValueError('Kundennummer nicht eindeutig. Bitte Administration informieren.')
                await self.event_log('Ticket · Kundensuche',{'actor_id':str(j.user.id),'channel_id':str(j.channel_id),'count':len(rows)})
                if not rows:
                    await j.followup.send('Keine Bestellungen zu dieser Kundennummer gefunden.',ephemeral=True);return
                e=discord.Embed(title='🔎 Kundenübersicht',description=f'**Kundennummer:** {n}\n**Kunde:** <@{next(iter(users))}>\n**Bestellungen:** {len(rows)}\n\nNur für dich sichtbar.',color=0x4936A8)
                for t in rows[-10:][::-1]:
                    product=discord.utils.escape_mentions(str(info(t).get('package','—')))[:150]
                    e.add_field(name=f'{order_number(t)} · {product}'[:256],value=f'Status: {stage(t)}\nZahlung: {payment_label(t)}',inline=False)
                if len(rows)>10:e.set_footer(text='Die 10 neuesten Bestellungen werden angezeigt.')
                await j.followup.send(embed=e,ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
            except ValueError as exc:
                await j.followup.send(str(exc)[:400],ephemeral=True)
            except Exception:
                log.exception('Interne Kundensuche fehlgeschlagen')
                await j.followup.send('Kundensuche momentan nicht verfügbar.',ephemeral=True)
        modal.on_submit=submit
        await i.response.send_modal(modal)

    async def customer_support_form(self,i,reference=''):
        if self.guild_id!=GUILD or i.guild_id!=GUILD or i.user.bot:raise ValueError('Falscher Server')
        modal=discord.ui.Modal(title='LiveryLab | Kunden-Support',timeout=600)
        number=discord.ui.TextInput(label='Kundennummer',placeholder='Nummer aus deiner Bestellung',default=str(reference)[:24] or None,max_length=24,required=True)
        problem=discord.ui.TextInput(label='Was ist dein Anliegen?',placeholder='Beschreibe dein Problem möglichst genau.',style=discord.TextStyle.paragraph,min_length=5,max_length=1500,required=True)
        modal.add_item(number);modal.add_item(problem)
        async def submit(j):
            await j.response.defer(ephemeral=True)
            try:
                await self.open_ticket(j,record_id(71),[('Kundennummer',number.value),('Anliegen',problem.value)])
            except ValueError as exc:
                await j.followup.send(str(exc)[:400],ephemeral=True)
            except Exception:
                log.exception('Kunden-Support konnte nicht erstellt werden')
                await j.followup.send('Ticket konnte nicht erstellt werden. Bitte versuche es erneut oder nutze den allgemeinen Support.',ephemeral=True)
        modal.on_submit=submit
        await i.response.send_modal(modal)

    async def store_ticket(self,i,nummer=None,admin=False):
        if i.guild_id!=GUILD:raise ValueError('Nur auf dem LiveryLab-Server verfügbar')
        q=f'id=eq.{int(nummer)}' if nummer is not None else f'channel_id=eq.{int(i.channel_id)}'
        rows=await self.db.get('tickets',q+'&limit=1')
        if not rows or not is_shop_ticket(rows[0]):raise ValueError('Bestellung nicht gefunden')
        t=rows[0];member=await self.guild().fetch_member(i.user.id)
        if member.bot:raise ValueError('Bots nicht zugelassen')
        if admin:await self.check_price_admin(i)
        elif str(i.user.id)!=str(t['user_id']) and not await self.ticket_admin(member):
            if str(i.user.id)!=str(info(t).get('developer_id')):raise ValueError('Keine Berechtigung für diese Bestellung')
            if not await self.developer_member(member) or not (await self.channel(t['channel_id'])).permissions_for(member).view_channel:raise ValueError('Keine aktuelle Entwicklerberechtigung')
        return t
    async def order_notify(self,t,text,*,final=False):
        # Intermediate changes stay on the order card and in the ticket.
        if not final or not is_shop_ticket(t) or not completed_order(t):return
        tid=int(t['id'])
        rows=await self.db.get('tickets',f'id=eq.{tid}&limit=1')
        if not rows:return
        current=rows[0]
        if not completed_order(current) or str(current['user_id'])!=str(t['user_id']):return
        meta=dict(current['metadata']);order=dict(info(current))
        if order.get('completion_dm_state'):return
        # Reserve one final notification before sending; do not duplicate on retries.
        order['completion_dm_state']='sending';meta['shop_order']=order
        changed=await self.db.patch('tickets',f'id=eq.{tid}&metadata->shop_order->>completion_dm_state=is.null',{'metadata':meta})
        if not changed:return
        try:
            u=await self.fetch_user(int(current['user_id']))
            msg=await u.send(view=order_dm_layout({**current,'metadata':meta},'BESTELLUNG ABGESCHLOSSEN',text),allowed_mentions=discord.AllowedMentions.none())
            state='sent'
        except discord.HTTPException:
            log.info('Abschluss-DM nicht zustellbar: %s',tid)
            state='failed'
        except Exception:
            log.exception('Abschluss-DM Versand unklar: %s',tid)
            state='uncertain'
        try:
            rows=await self.db.get('tickets',f'id=eq.{tid}&limit=1')
            if rows:
                fresh=dict(rows[0]['metadata']);o=dict(fresh['shop_order'])
                o['completion_dm_state']=state
                if state=='sent':o['completion_dm_message_id']=str(msg.id)
                fresh['shop_order']=o
                await self.db.patch('tickets',f'id=eq.{tid}&metadata->shop_order->>completion_dm_state=eq.sending',{'metadata':fresh})
            await self.event_log('Bestellung · Abschluss-DM',{'ticket_id':tid,'status':state})
        except Exception:log.exception('Abschluss-DM Status konnte nicht gespeichert werden')
    async def order_update(self,t,o):
        meta={**t['metadata'],'shop_order':o}
        if not await self.db.patch('tickets',f"id=eq.{t['id']}&status=eq.{t['status']}",{'metadata':meta}):raise ValueError('Bestellung gleichzeitig geändert')
        current={**t,'metadata':meta}
        try:
            channel=await self.channel(t['channel_id'])
            category=await self.record(t['category_id'],'ticket_categories')
            await self.route_active_shop_ticket(current,channel,category)
            await self.refresh_ticket_card(channel,current,category)
        except Exception:log.exception('Bestellkarte oder Ticketrouting noch nicht aktualisiert')
        return current
    async def order_progress(self,i,value,note,phase=None,*,ticket_id=None):
        if phase!='ready' or value!=100:raise ValueError('Nur Fertigstellung markieren; Fortschritt wurde entfernt')
        t=await self.store_ticket(i) if ticket_id is None else await self.interaction_ticket(i,ticket_id)
        async with self.locks.setdefault(f"ticket-action:{t['id']}",asyncio.Lock()):
            t=await self.interaction_ticket(i,t['id'])
            if not is_shop_ticket(t):raise ValueError('Keine Bestellung')
            o=dict(info(t))
            member=await self.guild().fetch_member(i.user.id)
            if not await self.developer_member(member) or (str(member.id)==str(t['user_id']) and member.id!=self.guild().owner_id) or (not await self.ticket_admin(member) and str(member.id)!=str(o.get('developer_id'))):raise ValueError('Nur zugewiesene Entwickler oder Administration dürfen Fortschritt bearbeiten')
            if t['status'] not in ('open','claimed') or paid_order(t) or completed_order(t) or o.get('payment_requested_at'):raise ValueError('Fortschritt ist nicht mehr bearbeitbar')
            agreed_price(o) # Fixed packages require no offer; custom requests do.
            if phase is not None and phase not in PHASES:raise ValueError('Unbekannter Status')
            if value is None:value=100 if phase=='ready' else progress(t)
            if not 0<=value<=100:raise ValueError('Fortschritt muss zwischen 0 und 100 liegen')
            # Corrections before payment can reduce progress.
            phase=phase or ('ready' if value==100 else 'development')
            if phase=='ready' and value!=100:raise ValueError('Fertigstellung benötigt 100 %')
            o.update(progress=value,phase=phase,started_at=o.get('started_at') or now().isoformat())
            if note.strip():o['update_note']=discord.utils.escape_mentions(note.strip())[:800]
            if phase=='ready':o['ready_at']=now().isoformat()
            else:o.pop('ready_at',None)
            current=await self.order_update(t,o)
        await self.event_log('Bestellung · Fertigstellung',{'ticket_id':t['id'],'actor_id':str(i.user.id),'progress':value})
        if phase=='ready':await self.order_notify(current,'Dein Auftrag ist fertiggestellt. Bitte kläre die Zahlung im Bestellticket.')
        await i.followup.send(tr('✅ Fortschritt gespeichert.','de'),ephemeral=True)
    async def order_assign(self,i,developer,self_assign=False,*,ticket_id=None):
        if i.guild_id!=GUILD:raise ValueError('Falscher Server')
        if ticket_id is None:
            rows=await self.db.get('tickets',f'channel_id=eq.{int(i.channel_id)}&status=in.(open,claimed)&limit=2')
            if len(rows)!=1 or not is_shop_ticket(rows[0]):raise ValueError('Keine eindeutige aktive Bestellung in diesem Kanal')
            tid=int(rows[0]['id'])
        else:
            tid=int(ticket_id)
        async with self.locks.setdefault(f"ticket-action:{tid}",asyncio.Lock()):
            t=await self.interaction_ticket(i,tid)
            if not is_shop_ticket(t):raise ValueError('Kein Shop-Ticket')
            o=dict(info(t));actor=await self.guild().fetch_member(i.user.id)
            admin=await self.ticket_admin(actor)
            if not admin and (not self_assign or developer.id!=actor.id):raise ValueError('Nur Selbstzuweisung oder Administration')
            if t['status'] not in ('open','claimed') or completed_order(t):raise ValueError('Auftrag ist geschlossen')
            if self_assign and o.get('developer_id') and str(o['developer_id'])!=str(actor.id):raise ValueError('Auftrag ist bereits vergeben')
            member=await self.guild().fetch_member(developer.id)
            if not await self.developer_member(member) or (str(member.id)==str(t['user_id']) and member.id!=self.guild().owner_id):raise ValueError('Entwicklerrolle erforderlich; keine Selbstzuweisung eigener Bestellung')
            if not (await self.channel(t['channel_id'])).permissions_for(member).view_channel:raise ValueError('Entwickler hat keinen Ticketzugriff')
            if str(o.get('developer_id'))!=str(member.id):
                o.update(developer_id=str(member.id),developer_assigned_at=now().isoformat())
            provisional={**t,'metadata':{**t['metadata'],'shop_order':o}}
            rows=await self.store_orders(True)
            o['developer_queue_position']=queue_positions([x for x in rows if x['id']!=tid]+[provisional]).get(tid)
            current=await self.order_update(t,o)
        await self.event_log('Bestellung · Entwickler zugewiesen',{'ticket_id':t['id'],'actor_id':str(i.user.id),'developer_id':str(developer.id)})
        await self.order_notify(current,'Ein Entwickler wurde deinem Auftrag zugewiesen.')
        await i.followup.send(f"✅ Entwickler: <@{developer.id}> · {queue_label(current)}",ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
    async def route_active_shop_ticket(self,t,channel,category):
        if self.guild_id!=GUILD or not is_shop_ticket(t) or t['status'] not in ('open','claimed'):return
        dest=category['data'].get('claimed_category_id' if info(t).get('developer_id') else 'category_id')
        if not dest or str(channel.category_id)==str(dest):return
        parent=await self.channel(dest)
        if not isinstance(parent,discord.CategoryChannel) or not isinstance(channel,discord.TextChannel):
            raise ValueError('Ticket-Ziel oder Ticketkanal ungültig')
        await channel.edit(category=parent,sync_permissions=False,reason='LiveryLab Bestellrouting')

    async def studio_developer_queue_sync(self):
        if self.guild_id!=GUILD:return
        rows=await self.store_orders(True);positions=queue_positions(rows)
        for row in rows:
            async with self.locks.setdefault(f"ticket-action:{row['id']}",asyncio.Lock()):
                try:
                    current=(await self.db.get('tickets',f"id=eq.{row['id']}&limit=1"))[0]
                    if current['status'] in ('open','claimed') and current.get('channel_id'):
                        await self.route_active_shop_ticket(current,await self.channel(current['channel_id']),await self.record(current['category_id'],'ticket_categories'))
                except Exception:log.exception('Bestellrouting fehlgeschlagen: %s',row['id'])
            expected=positions.get(row['id'])
            if info(row).get('developer_queue_position')==expected:continue
            async with self.locks.setdefault(f"ticket-action:{row['id']}",asyncio.Lock()):
                current=(await self.db.get('tickets',f"id=eq.{row['id']}&limit=1"))[0]
                if current['status'] not in ('open','claimed') or info(current).get('developer_id')!=info(row).get('developer_id') or info(current).get('developer_assigned_at')!=info(row).get('developer_assigned_at'):continue
                o=dict(info(current));o['developer_queue_position']=None if completed_order(current) else expected
                # Queue position is no longer visible on the order card.
                await self.db.patch('tickets',f"id=eq.{current['id']}&status=eq.{current['status']}",{'metadata':{**current['metadata'],'shop_order':o}})
    async def order_work_button(self,i,target):
        tid_s,action=target.split(':',1);tid=int(tid_s)
        t=await self.interaction_ticket(i,tid);o=info(t)
        lang='de'
        if not is_shop_ticket(t):raise ValueError('Keine Bestellung')
        actor=await self.guild().fetch_member(i.user.id);admin=await self.ticket_admin(actor)
        if not await self.developer_member(actor):raise ValueError('Nur Entwickler oder Administration')
        if t['status'] not in ('open','claimed') or completed_order(t):
            if not admin:raise ValueError('Abgeschlossene oder geschlossene Aufträge werden nur durch die Administration verwaltet')
        if action=='open' and not o.get('developer_id') and t['status'] in ('open','claimed') and not completed_order(t):
            await i.response.defer(ephemeral=True)
            await self.order_assign(i,actor,self_assign=True,ticket_id=tid);return
        if str(actor.id)==str(t['user_id']) and actor.id!=self.guild().owner_id or not admin and str(actor.id)!=str(o.get('developer_id')):raise ValueError('Nur zuständiger Entwickler')
        if action in ('progress','phase'):raise ValueError('Fortschrittsverwaltung wurde entfernt')
        if action=='offer':
            await self.price_menu(i,ticket_id=tid);return
        if action=='legacy_progress':raise ValueError('Fortschrittsverwaltung wurde entfernt')
        if action=='disabled_legacy_progress':
            modal=discord.ui.Modal(title=tr('Entwicklungsfortschritt',lang))
            value=discord.ui.TextInput(label=tr('Fortschritt (0–100)',lang),default=str(progress(t)),max_length=3)
            note=discord.ui.TextInput(label=tr('Update für den Kunden',lang),style=discord.TextStyle.paragraph,max_length=500,required=False)
            modal.add_item(value);modal.add_item(note)
            async def submit(j):
                await j.response.defer(ephemeral=True)
                try:await self.order_progress(j,int(value.value),note.value)
                except Exception as e:await j.followup.send(str(e)[:400],ephemeral=True)
            modal.on_submit=submit
            await i.response.send_modal(modal);return
        if action=='payment_request':
            await self.check_price_admin(i)
            await i.response.defer(ephemeral=True)
            cfg=await self.store_settings();methods=cfg['methods'] if not o.get('giveaway_id') else ['Kostenlos']
            if not methods:raise ValueError('Zahlungsmethoden zuerst mit /store konfigurieren')
            view=discord.ui.View(timeout=None);view.add_item(discord.ui.Select(placeholder='Zahlungsmethode wählen',options=[discord.SelectOption(label=x,value=x) for x in methods],custom_id=f'll10:order_work:{tid}:payment_method'))
            await i.followup.send(tr('Zahlungsaufforderung nach Fertigstellung erstellen.',lang),view=localize_view(view,lang),ephemeral=True);return
        if action=='payment_method':
            await i.response.defer(ephemeral=True)
            values=i.data.get('values',[])
            if len(values)!=1:raise ValueError('Zahlungsmethode auswählen')
            await self.order_payment_request(i,values[0]);return
        if action=='phase':
            await i.response.defer(ephemeral=True)
            values=i.data.get('values',[])
            if len(values)!=1 or values[0] not in PHASES:raise ValueError('Ungültiger Status')
            await self.order_progress(i,None,'',values[0]);return
        if action=='queue':
            await i.response.defer(ephemeral=True)
            await self.store_queue(i);return
        if action!='open':raise ValueError('Unbekannte Aktion')
        await i.response.defer(ephemeral=True)
        view=discord.ui.View(timeout=None)
        locked=t['status'] not in ('open','claimed') or paid_order(t) or completed_order(t) or bool(o.get('payment_requested_at'))
        if custom_order(o) and (o.get('offer') or {}).get('state')!='accepted' and not locked:
            view.add_item(discord.ui.Button(label='Give Offer',emoji='💶',style=discord.ButtonStyle.primary,custom_id=f'll10:order_work:{tid}:offer'))
        can_finish=not custom_order(o) or (o.get('offer') or {}).get('state')=='accepted'
        for label,target,style,disabled in [('Als erledigt markieren','ready',3,locked or not can_finish or bool(o.get('ready_at'))),('Geld anfordern','request',1,locked or not o.get('ready_at')),('Geld erhalten','money',3,not o.get('ready_at') or paid_order(t) or completed_order(t) or t['status'] not in ('open','claimed')),('Übergabe abgeschlossen','deliver',3,not paid_order(t) or completed_order(t) or t['status'] not in ('open','claimed')),('Ticket schließen','close',4,t['status'] not in ('open','claimed'))]:
            view.add_item(discord.ui.Button(label=label,style=discord.ButtonStyle(style),custom_id=f'll10:order_dev:{tid}:{target}',disabled=disabled))
        await i.followup.send(embed=discord.Embed(title='🛠️ Bestellung verwalten',description=f"**{order_number(t)}**\n{displayed_price(t)}",color=0x4936A8),view=localize_view(view,lang),ephemeral=True)
    async def order_payment_request(self,i,method,*,ticket_id=None):
        if ticket_id is None:
            await self.check_price_admin(i);t=await self.store_ticket(i,admin=True)
        else:
            t=await self.interaction_ticket(i,ticket_id)
            if not is_shop_ticket(t):raise ValueError('Keine Bestellung')
        async with self.locks.setdefault(f"ticket-action:{t['id']}",asyncio.Lock()):
            t=await self.interaction_ticket(i,t['id']);o=dict(info(t))
            actor=await self.guild().fetch_member(i.user.id)
            if not await self.developer_member(actor) or (str(actor.id)==str(t['user_id']) and actor.id!=self.guild().owner_id) or (not await self.ticket_admin(actor) and str(actor.id)!=str(o.get('developer_id'))):raise ValueError('Nur zuständiger Developer oder Administration')
            if t['status'] not in ('open','claimed') or completed_order(t) or paid_order(t) or o.get('payment_requested_at'):raise ValueError('Keine neue Zahlungsaufforderung möglich')
            if progress(t)!=100 or not o.get('ready_at'):raise ValueError('Erst nach Fertigstellung und Vorschau zulässig')
            agreed_price(o)
            amount=agreed_price(o);cfg=await self.store_settings()
            if amount:method=gift_card_method(method)
            o.update(payment_requested_at=now().isoformat(),payment_method=method if amount else 'Kostenlos',payment_due_at=(now()+timedelta(days=int(cfg['payment_days']))).isoformat())
            current=await self.order_update(t,o)
        text=f"Dein Auftrag ist fertiggestellt. Betrag: **{euros(amount)}** · Methode: {o['payment_method']} · Frist: {date_value(o['payment_due_at'])}. Gift Cards nur über einen zulässigen Einlöseweg außerhalb von Discord abwickeln. Keine PINs, Codes oder Code-Screenshots im Ticket oder per DM senden. Der Owner prüft den Eingang manuell. Keine automatische Abbuchung."
        lang=ticket_lang(t)
        await (await self.channel(t['channel_id'])).send(embed=discord.Embed(title=tr('💳 Zahlungsaufforderung' if amount else '🎁 Kostenloser Auftrag bereit',lang),description=tr(text,lang),color=0x4936A8),allowed_mentions=discord.AllowedMentions.none())
        await self.event_log('Bestellung · Zahlungsanforderung',{'ticket_id':t['id'],'actor_id':str(i.user.id),'amount_cents':amount,'method':o['payment_method']})
        await self.order_notify(current,text)
        await i.followup.send(tr('✅ Zahlungsanforderung gespeichert.','de'),ephemeral=True)
    async def store_reminders(self):
        if self.guild_id!=GUILD:return
        rows=await self.db.get('tickets','status=in.(open,claimed)&metadata->shop_order->>payment_requested_at=not.is.null&metadata->shop_order->>payment_confirmed_at=is.null&limit=100')
        for row in rows:
            async with self.locks.setdefault(f"ticket-action:{row['id']}",asyncio.Lock()):
                try:
                    t=(await self.db.get('tickets',f"id=eq.{row['id']}&limit=1"))[0];o=dict(info(t))
                    if paid_order(t) or t['status'] not in ('open','claimed') or not o.get('payment_due_at') or o.get('giveaway_id'):continue
                    deadline=datetime.fromisoformat(o['payment_due_at'])
                    last=o.get('payment_reminder_at')
                    if deadline>now()+timedelta(days=1) or last and now()-datetime.fromisoformat(last)<timedelta(days=2):continue
                    if int(o.get('payment_reminders',0))>=3:continue
                    o.update(payment_reminder_at=now().isoformat(),payment_reminders=int(o.get('payment_reminders',0))+1)
                    current=await self.order_update(t,o)
                    await self.order_notify(current,'Freundliche Zahlungserinnerung · Frist: '+date_value(o['payment_due_at'])+'. Bei Rückfragen bitte im Ticket melden.')
                except Exception:log.exception('Zahlungserinnerung fehlgeschlagen')
    async def my_orders(self,i,nummer=None,support=False):
        if i.guild_id!=GUILD or i.user.bot:raise ValueError('Nur auf dem LiveryLab-Server verfügbar')
        lang='de'
        if nummer is not None:
            t=await self.store_ticket(i,nummer)
            if str(t['user_id'])!=str(i.user.id):raise ValueError('Nur eigene Bestellungen')
            if support:
                await i.followup.send('Bitte nutze das Kunden-Support-Panel und gib deine Kundennummer sowie dein Anliegen ein.',ephemeral=True);return
            await i.followup.send(embed=order_card({**t,'metadata':{**t['metadata'],'language':lang}}),ephemeral=True);return
        rows=await self.store_orders(uid=i.user.id)
        text='\n'.join(f"**{order_number(t)}** · {info(t)['package']}\n{stage(t)} · {displayed_price(t)}" for t in rows[-15:][::-1])
        await i.followup.send(tr(text[:1950] or 'Du hast noch keine Bestellungen.',lang),ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
    async def store_queue(self,i):
        if i.guild_id!=GUILD:raise ValueError('Falscher Server')
        member=await self.guild().fetch_member(i.user.id)
        if not await self.developer_member(member):raise ValueError('Nur Entwickler oder Administration')
        rows=[t for t in await self.store_orders(True) if not completed_order(t)]
        positions=queue_positions(rows);own=[t for t in rows if str(info(t).get('developer_id'))==str(member.id)]
        own.sort(key=lambda t:positions.get(t['id'],999999))
        text='\n\n'.join(f"**#{positions[t['id']]} · {order_number(t)}**\n{info(t)['package']} · {stage(t)}" for t in own[:20])
        e=discord.Embed(title='📋 DEINE ENTWICKLER-WARTESCHLANGE',description=f"**{len(own)} aktive Aufträge**\n\n"+(text[:3000] or 'Du hast aktuell keine Aufträge.'),color=0x6366F1)
        if await self.ticket_admin(member):
            counts={}
            for t in rows:
                uid=info(t).get('developer_id')
                if uid:counts[uid]=counts.get(uid,0)+1
            e.add_field(name='Team-Auslastung',value=('\n'.join(f'<@{u}> · **{n}**' for u,n in counts.items())[:950] or 'Keine Zuweisungen')+f"\nNicht zugewiesen: **{sum(not info(t).get('developer_id') for t in rows)}**",inline=False)
        await i.followup.send(embed=localize_embed(e,'de'),ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
    async def store_revenue(self,i,customer=None):
        await self.store_owner(i);rows=await self.store_orders(uid=customer.id if customer else None)
        paid=[t for t in rows if paid_order(t) and not info(t).get('giveaway_id')]
        total=sum(int(info(t).get('paid_cents',0)) for t in paid)
        berlin=ZoneInfo('Europe/Berlin');today=now().astimezone(berlin).date()
        daily=monthly=yearly=0
        for t in paid:
            o=info(t)
            try:
                dt=datetime.fromisoformat(o['payment_confirmed_at'])
                if dt.tzinfo is None:continue
                day=dt.astimezone(berlin).date();amount=int(o.get('paid_cents',0))
            except (TypeError,ValueError,KeyError):continue
            if day==today:daily+=amount
            if (day.year,day.month)==(today.year,today.month):monthly+=amount
            if day.year==today.year:yearly+=amount
        completed=sum(completed_order(t) for t in rows)
        e=discord.Embed(title='Private Kundenübersicht' if customer else 'Private Umsatzübersicht',description=f"**Bestellungen:** {len(rows)}\n**Abgeschlossen:** {completed}\n**Bestätigte Zahlungen:** {len(paid)}\n**Bestätigter Gesamtumsatz:** {euros(total)}\n-# Keine Buchhaltung; Erstattungen und externe Zahlungen sind nicht erfasst.",color=0x4936A8)
        e.add_field(name='Heute',value=euros(daily))
        e.add_field(name='Diesen Monat',value=euros(monthly))
        e.add_field(name='Dieses Jahr',value=euros(yearly))
        e.set_footer(text='Bestätigter Gegenwert; keine Bankumsatz- oder Gewinnberechnung.')
        if customer:e.add_field(name='Kunde',value=f'<@{customer.id}>')
        await i.followup.send(embed=e,ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
    async def store_manage(self,i,state,capacity,methods,payment_days,support_days,product,price,enabled):
        await self.store_owner(i)
        if product and product not in (*PRODUCTS,'custom'):raise ValueError('Produkt: discord, bot, website oder custom')
        async with self.locks.setdefault('store:admission',asyncio.Lock()):
            r=await self.record(SETTINGS);cfg=store_config(r['data'])
            if state:cfg['state']=state
            if capacity is not None:cfg['capacity']=capacity
            if methods is not None:
                cfg['methods']=[gift_card_method(methods)]
            if payment_days is not None:cfg['payment_days']=payment_days
            if support_days is not None:cfg['support_days']=support_days
            if price:
                if not product or product=='custom':raise ValueError('Preis benötigt discord, bot oder website')
                key,sep,amount=price.partition(':')
                if not sep or key not in ('small','large'):raise ValueError('Preisformat: small:15,00 oder large:25,00')
                cfg['prices']={**cfg['prices'],product+':'+key:euros(cents(amount))}
            if enabled is not None:
                if not product:raise ValueError('Produkt angeben')
                disabled=set(cfg['disabled'])
                if enabled:disabled.discard(product)
                else:disabled.add(product)
                cfg['disabled']=sorted(disabled)
            if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**r['data'],'store_v1':cfg}}):raise ValueError('Store gleichzeitig geändert')
        await self.refresh()
        await self.event_log('Store · Einstellungen geändert',{'actor_id':str(i.user.id),'state':cfg['state']})
        await i.followup.send(f"**Store:** {cfg['state']} · Plätze: {cfg['capacity']}\n**Zahlungsmethoden:** "+(', '.join(cfg['methods']) or 'noch nicht eingerichtet')+f"\n**Zahlungsfrist:** {cfg['payment_days']} Tage\n**Freiwilliger Support:** {cfg['support_days']} Tage\nDeaktiviert: "+(', '.join(cfg['disabled']) or 'keine'),ephemeral=True)
    async def store_admin_panel(self,i):
        await self.store_owner(i)
        v=discord.ui.View(timeout=None)
        for label,target in [('Warteschlange','queue'),('Umsatz','revenue'),('Store-Status','status')]:
            v.add_item(discord.ui.Button(label=label,style=discord.ButtonStyle.primary,custom_id='nova:store_admin:'+target))
        await i.followup.send(embed=discord.Embed(title='LiveryLab | Admin Center',description='**Bestellungen und Store**\n/order · /offer · /progress · /payment · /deliver\n/store · /customer · /myorders\nPrivate Auswertungen über die Buttons.',color=0x35115C),view=v,ephemeral=True)
    async def store_admin_button(self,i,target):
        await self.store_owner(i);await i.response.defer(ephemeral=True)
        if target=='queue':await self.store_queue(i)
        elif target=='revenue':await self.store_revenue(i)
        elif target=='status':
            cfg=await self.store_settings();rows=[t for t in await self.store_orders(True) if not completed_order(t)]
            await i.followup.send(f"Store: {cfg['state']} · freie Plätze: {max(0,cfg['capacity']-len(rows))}",ephemeral=True)
        else:raise ValueError('Unbekannte Aktion')

    async def order_info_button(self,i,target):
        tid,action=target.split(':',1)
        await i.response.defer(ephemeral=True)
        t=await self.store_ticket(i,int(tid))
        if str(t['channel_id'])!=str(i.channel_id):raise ValueError('Falscher Bestellkanal')
        o=info(t);lang='de'
        if action=='progress':
            await i.followup.send(embed=discord.Embed(title=tr('📊 Entwicklungsfortschritt',lang),description=tr(f"{bar(progress(t))}\n**{progress(t)} %** – {stage(t)}\n\n{queue_label(t)}",lang)+'\n\n'+str(o.get('update_note',''))[:800],color=order_color(t)),ephemeral=True)
        elif action=='developer':
            await i.followup.send(embed=discord.Embed(title=tr('💬 Dein Entwickler',lang),description=tr(('**<@'+str(o['developer_id'])+'>**' if o.get('developer_id') else 'Noch nicht zugewiesen')+'\n\n'+queue_label(t),lang),color=0x6366F1),ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
        elif action=='payment':
            await i.followup.send(f"**{order_number(t)}** · {displayed_price(t)}\n{stage(t)}\nMethode: {o.get('payment_method','Noch nicht vereinbart')}\nFrist: {date_value(o.get('payment_due_at'))}\nZahlung erst nach Fertigstellung. Keine automatische Abbuchung.",ephemeral=True)
        elif action=='support':
            if str(t['user_id'])!=str(i.user.id):raise ValueError('Nur der Kunde kann zu seiner Bestellung Support eröffnen')
            await self.my_orders(i,int(tid),True)
        else:raise ValueError('Unbekannte Aktion')
