"""Persistent scheduled campaigns, free service prizes and safe, single-use redemption."""
import asyncio, logging, secrets, uuid, re
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo
import discord
from studio_i18n import tr
from studio_launch import GUILD
from studio_verify import MEMBER, ENTRY
from studio_shop import get_package
log=logging.getLogger('novalab')
GIVEAWAY='studio_giveaway_v1'
ANNOUNCEMENT='studio_announcement_v1'
PRIZES={'bot:small':'Discord-Bot · Klein','bot:large':'Discord-Bot · Groß','discord:small':'Discord-Server · Klein','discord:large':'Discord-Server · Groß','website:small':'Website · Klein','website:large':'Website · Groß'}
MAX_ENTRIES=5000
def now():return datetime.now(timezone.utc)
def parse_start(value):
    if not value or value.strip().lower() in ('jetzt','now'):return now()
    try:dt=datetime.fromisoformat(value.strip().replace('Z','+00:00'))
    except ValueError:raise ValueError('Start: JJJJ-MM-TT HH:MM (Berlin) oder ISO-8601 mit Zeitzone')
    if dt.tzinfo is None:
        tz=ZoneInfo('Europe/Berlin');a=dt.replace(tzinfo=tz,fold=0);b=dt.replace(tzinfo=tz,fold=1)
        if a.utcoffset()!=b.utcoffset():raise ValueError('Zeitumstellung: bitte expliziten UTC-Offset angeben')
        dt=a
    dt=dt.astimezone(timezone.utc)
    if dt<now()-timedelta(minutes=1) or dt>now()+timedelta(days=365):raise ValueError('Start muss innerhalb des nächsten Jahres liegen')
    return max(dt,now())
def time_value(value):return datetime.fromisoformat(value)
def color_value(value):
    if not re.fullmatch(r'#?[0-9a-fA-F]{6}',value):raise ValueError('Farbe als HEX angeben, z. B. #4936A8')
    return int(value.lstrip('#'),16)
def clean(value,limit,required=True):
    s=str(value or '').strip()
    if (required and not s) or len(s)>limit:raise ValueError(f'Text benötigt maximal {limit} Zeichen')
    return discord.utils.escape_mentions(s)
def https_url(value):
    if value and not (value.startswith('https://') and len(value)<=1000):raise ValueError('Nur HTTPS-Links erlaubt')
    return value or ''
def gift_package(prize):
    if prize not in PRIZES:raise ValueError('Ungültiger Gewinn')
    product,package=get_package(prize)
    return product['category'],{**package,'price':'0 €'}
def choose_winners(entrants,count):
    pool=list(dict.fromkeys(str(x) for x in entrants))
    return secrets.SystemRandom().sample(pool,min(count,len(pool)))
def code_for(rid,uid):
    # A code is random and additionally bound to the exact winner ID. Never sent publicly.
    return 'NOVA-'+secrets.token_hex(8).upper()
def giveaway_card(r,preview=False):
    d=r['data'];state=d['state'];view=discord.ui.LayoutView(timeout=None)
    start=int(time_value(d['start_at']).timestamp());end=int(time_value(d['end_at']).timestamp())
    lines=['## 🎁 '+d['title'],'**LIVERYLAB GIVEAWAY**',d['description'],f"**🏆 Gewinn**\n{PRIZES[d['prize']]} — kostenlos",f"**Teilnehmer:** {len(d.get('entrants',[]))}  •  **Max. Gewinner:** {d['winner_count']}"]
    if state=='ended':
        winners=list(d.get('winners',{}))
        lines.append('**Auslosung abgeschlossen**\n'+(' · '.join(f'<@{u}>' for u in winners) if winners else 'Keine Teilnehmer.'))
        if winners:lines.append('Gewinner können ihren persönlichen Code mit `/redeem` abrufen und einlösen.')
    elif state=='cancelled':lines.append('**Giveaway abgebrochen.**')
    else:
        lines.append(f'**Start:** <t:{start}:F>\n**Ende:** <t:{end}:F> · <t:{end}:R>')
        if d.get('required_role'):lines.append(f"**Teilnahmebedingung:** <@&{d['required_role']}>")
        lines.append('-# Ein Los pro Person. Kostenlos und ohne Kaufpflicht. Erneut klicken zum Austreten.')
    parts=[discord.ui.TextDisplay('\n\n'.join(x for x in lines if x))]
    if state not in ('ended','cancelled'):
        parts.append(discord.ui.ActionRow(discord.ui.Button(label=d['entry_label'],emoji='🎉',style=discord.ButtonStyle.primary,custom_id=f"nova:giveaway_entry:{r['id']}",disabled=preview)))
    if d.get('banner'):parts.append(discord.ui.MediaGallery(discord.MediaGalleryItem(media=d['banner'])))
    parts.extend([discord.ui.Separator(),discord.ui.TextDisplay('-# LiveryLab Studios • Giveaway '+r['id'])])
    view.add_item(discord.ui.Container(*parts,accent_colour=d['color']))
    if view.content_length()>4000:raise ValueError('Giveaway-Text zu lang')
    return view
def announcement_card(r,preview=False):
    d=r['data'];view=discord.ui.LayoutView(timeout=None)
    children=[discord.ui.TextDisplay('## 📢 '+d['title']+'\n\n'+d['description'])]
    if d.get('url'):children.append(discord.ui.ActionRow(discord.ui.Button(label=d['link_label'],url=d['url'])))
    if d.get('banner'):children.append(discord.ui.MediaGallery(discord.MediaGalleryItem(media=d['banner'])))
    children.extend([discord.ui.Separator(),discord.ui.TextDisplay('-# LiveryLab Studios • Announcement '+r['id'])])
    view.add_item(discord.ui.Container(*children,accent_colour=d['color']))
    return view
def marker(r):
    return 'LiveryLab Studios • '+('Giveaway ' if r['data']['type']==GIVEAWAY else 'Announcement ')+r['id']
def message_matches(msg,bot_id,tag):
    if msg.author.id!=bot_id:return False
    def visit(items):
        for x in items:
            if getattr(x,'content','').strip()=='-# '+tag:return True
            if visit(getattr(x,'children',[])):return True
        return False
    return visit(msg.components)
class StudioGiveaways:
    async def campaign_channel(self,cid):
        c=await self.channel(cid);g=self.guild()
        if not isinstance(c,discord.TextChannel) or c.id in ENTRY or c.name.startswith('ticket-'):raise ValueError('Bitte einen öffentlichen Textkanal auswählen')
        member=g.get_role(MEMBER)
        if not member or not c.permissions_for(member).view_channel:raise ValueError('Kanal ist für Mitglieder nicht sichtbar')
        perms=c.permissions_for(g.me)
        if not perms.send_messages or not perms.read_message_history:raise ValueError('Bot braucht Nachrichten senden und Verlauf lesen')
        return c
    async def campaign_record(self,id,kind):
        r=await self.record(str(uuid.UUID(str(id))),'modules')
        if r['data'].get('type')!=kind:raise ValueError('Unbekannte Aktion')
        return r
    async def save_campaign(self,r,d):
        rows=await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':d})
        if not rows:raise RuntimeError('Eintrag wurde gleichzeitig geändert, bitte erneut versuchen')
        result=rows[0]
        if r['data'].get('state')!=d.get('state'):await self.event_log('Giveaway' if d['type']==GIVEAWAY else 'Announcement',{'campaign_id':r['id'],'state':d['state']})
        return result
    async def create_giveaway(self,i,kanal,gewinn,dauer_minuten,gewinner,start,titel,beschreibung,farbe,button,banner,rolle):
        await self.check_price_admin(i)
        await self.campaign_channel(str(kanal.id))
        if gewinn not in PRIZES or not 1<=gewinner<=20 or not 1<=dauer_minuten<=43200:raise ValueError('1–20 Gewinner, Laufzeit 1 Minute bis 30 Tage')
        begin=parse_start(start)
        if rolle and (rolle.is_default() or rolle.managed):raise ValueError('Bitte eine normale Teilnehmerrolle auswählen')
        d={'type':GIVEAWAY,'state':'scheduled','title':clean(titel,120),'description':clean(beschreibung,1500,False),'prize':gewinn,'channel_id':str(kanal.id),'start_at':begin.isoformat(),'end_at':(begin+timedelta(minutes=dauer_minuten)).isoformat(),'winner_count':gewinner,'entry_label':clean(button,70),'color':color_value(farbe),'banner':https_url(banner),'required_role':str(rolle.id) if rolle else None,'entrants':[],'winners':{},'created_by':str(i.user.id)}
        r={'id':str(uuid.uuid4()),'kind':'modules','name':'Giveaway · '+d['title'],'data':d}
        giveaway_card(r,True)
        await self.campaign_preview(i,r)
    async def create_announcement(self,i,kanal,titel,text,start,farbe,banner,link,link_text):
        await self.check_price_admin(i);await self.campaign_channel(str(kanal.id))
        d={'type':ANNOUNCEMENT,'state':'scheduled','channel_id':str(kanal.id),'title':clean(titel,120),'description':clean(text,2400),'start_at':parse_start(start).isoformat(),'color':color_value(farbe),'banner':https_url(banner),'url':https_url(link),'link_label':clean(link_text,70),'created_by':str(i.user.id)}
        r={'id':str(uuid.uuid4()),'kind':'modules','name':'Announcement · '+d['title'],'data':d}
        await self.campaign_preview(i,r)
    async def campaign_preview(self,i,r):
        preview=giveaway_card(r,True) if r['data']['type']==GIVEAWAY else announcement_card(r,True)
        await i.followup.send(view=preview,ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
        view=discord.ui.View(timeout=180)
        confirm=discord.ui.Button(label='Veröffentlichung bestätigen',style=discord.ButtonStyle.success)
        async def submit(j):
            if j.user.id!=i.user.id or j.guild_id!=GUILD:
                await j.response.send_message('Nicht berechtigt.',ephemeral=True);return
            await j.response.defer(ephemeral=True)
            async with self.locks.setdefault('campaign:create:'+r['id'],asyncio.Lock()):
                try:
                    await self.check_price_admin(j)
                    await self.campaign_channel(r['data']['channel_id'])
                    existing=await self.db.get('records',f"id=eq.{r['id']}&limit=1")
                    if not existing:await self.db.insert('records',r)
                    view.stop()
                    await j.followup.send(f"✅ Gespeichert. Start: <t:{int(time_value(r['data']['start_at']).timestamp())}:F> · <#{r['data']['channel_id']}>\nID: `{r['id']}`",ephemeral=True)
                except Exception as e:await j.followup.send(str(e)[:400],ephemeral=True)
        confirm.callback=submit;view.add_item(confirm)
        await i.followup.send(f"Vorschau · Ziel: <#{r['data']['channel_id']}>. Erst nach Bestätigung wird die Veröffentlichung eingeplant.",view=view,ephemeral=True)
    async def campaign_message(self,r,c):
        d=r['data']
        if d.get('message_id'):
            try:m=await c.fetch_message(int(d['message_id']))
            except discord.NotFound:raise ValueError('Veröffentlichte Nachricht wurde gelöscht')
            if not (message_matches(m,self.user.id,marker(r)) or message_matches(m,self.user.id,marker(r).replace('LiveryLab','NovaLab'))):raise ValueError('Fremde Kampagnennachricht')
            return m
        async for m in c.history(limit=100):
            if (message_matches(m,self.user.id,marker(r)) or message_matches(m,self.user.id,marker(r).replace('LiveryLab','NovaLab'))):return m
        return None
    async def publish_campaign(self,r):
        d=r['data'];c=await self.campaign_channel(d['channel_id'])
        if d['state']=='scheduled':
            r=await self.save_campaign(r,{**d,'state':'publishing'});d=r['data']
            # No automatic duplicate on an ambiguous send; a restart can recover by marker.
            m=await c.send(view=giveaway_card(r) if d['type']==GIVEAWAY else announcement_card(r),allowed_mentions=discord.AllowedMentions.none())
        else:
            m=await self.campaign_message(r,c)
            if not m:raise RuntimeError('Versandstatus unklar; keine doppelte Veröffentlichung. Administration prüfen.')
        await self.save_campaign(r,{**d,'message_id':str(m.id),'state':'active' if d['type']==GIVEAWAY else 'sent'})
    async def refresh_giveaway(self,r):
        c=await self.campaign_channel(r['data']['channel_id'])
        m=await self.campaign_message(r,c)
        if m:await m.edit(view=giveaway_card(r),allowed_mentions=discord.AllowedMentions.none())
    async def giveaway_entry(self,i,id):
        if i.guild_id!=GUILD or i.user.bot:raise ValueError('Nur Mitglieder dürfen teilnehmen')
        await i.response.defer(ephemeral=True)
        async with self.locks.setdefault('campaign:'+id,asyncio.Lock()):
            r=await self.campaign_record(id,GIVEAWAY);d=r['data']
            if d['state']!='active' or now()>=time_value(d['end_at']):raise ValueError('Giveaway ist nicht mehr offen')
            if str(i.channel_id)!=d['channel_id'] or not i.message or str(i.message.id)!=d['message_id'] or not (message_matches(i.message,self.user.id,marker(r)) or message_matches(i.message,self.user.id,marker(r).replace('LiveryLab','NovaLab'))):raise ValueError('Bitte die aktuelle Giveaway-Nachricht verwenden')
            member=await self.guild().fetch_member(i.user.id);roles={str(x.id) for x in member.roles}
            if str(MEMBER) not in roles and not member.guild_permissions.administrator:raise ValueError('Bitte zuerst verifizieren')
            uid=str(i.user.id);entries=list(dict.fromkeys(d.get('entrants',[])))
            if uid in entries:entries.remove(uid);joined=False
            else:
                if d.get('required_role') and d['required_role'] not in roles:raise ValueError('Dir fehlt die benötigte Teilnehmerrolle')
                if len(entries)>=MAX_ENTRIES:raise ValueError('Maximale Teilnehmerzahl erreicht')
                entries.append(uid);joined=True
            r=await self.save_campaign(r,{**d,'entrants':entries})
            await i.followup.send(tr('🎉 Du nimmst teil!' if joined else 'Du bist ausgetreten.','de'),ephemeral=True)
            try:await self.refresh_giveaway(r)
            except Exception:log.exception('Giveaway-Zähler wird erneut synchronisiert')
    async def draw_giveaway(self,r):
        d=r['data'];candidates=set(d.get('entrants',[]));eligible=[]
        # Check current membership and required role without one REST request per entrant.
        async for member in self.guild().fetch_members(limit=None):
            if str(member.id) not in candidates or member.bot:continue
            roles={str(x.id) for x in member.roles}
            if (str(MEMBER) in roles or member.guild_permissions.administrator) and (not d.get('required_role') or d['required_role'] in roles):eligible.append(str(member.id))
        winners={uid:{'code':code_for(r['id'],uid),'state':'available','notified':False} for uid in choose_winners(eligible,d['winner_count'])}
        return await self.save_campaign(r,{**d,'state':'ended','winners':winners,'result_pending':True,'ended_at':now().isoformat()})
    async def notify_giveaway(self,r):
        d=r['data'];await self.refresh_giveaway(r)
        winners={uid:dict(v) for uid,v in d.get('winners',{}).items()}
        for uid,w in winners.items():
            if w.get('notified'):continue
            try:
                member=await self.guild().fetch_member(int(uid))
                lang='de'
                message=f"🎉 Du hast **{PRIZES[d['prize']]}** bei LiveryLab gewonnen!\nDein persönlicher Code: `{w['code']}`\nNutze `/redeem` auf dem LiveryLab-Server. Dein Gewinn kostet 0 €."
                await member.send(message,allowed_mentions=discord.AllowedMentions.none())
            except discord.HTTPException:pass  # Code remains retrievable via /redeem, even with DMs disabled.
            w['notified']=True
        await self.save_campaign(r,{**d,'winners':winners,'result_pending':False})
    async def studio_campaign_worker(self):
        if self.guild_id!=GUILD:return
        rows=await self.db.get('records',f"kind=eq.modules&data->>type=in.({GIVEAWAY},{ANNOUNCEMENT})&data->>state=in.(scheduled,publishing,active)&limit=100")
        pending=await self.db.get('records',f"kind=eq.modules&data->>type=eq.{GIVEAWAY}&data->>result_pending=eq.true&limit=100")
        for item in {r['id']:r for r in rows+pending}.values():
            async with self.locks.setdefault('campaign:'+item['id'],asyncio.Lock()):
                try:
                    r=await self.campaign_record(item['id'],item['data']['type']);d=r['data'];state=d['state']
                    if state=='scheduled' and now()>=time_value(d['start_at']):
                        if d['type']==GIVEAWAY and now()>=time_value(d['end_at']):
                            await self.save_campaign(r,{**d,'state':'cancelled','reason':'Bot während gesamter Laufzeit offline'})
                        else:await self.publish_campaign(r)
                    elif state=='publishing':await self.publish_campaign(r)
                    elif state=='active' and now()>=time_value(d['end_at']):
                        r=await self.draw_giveaway(r);await self.notify_giveaway(r)
                    elif state=='ended' and d.get('result_pending'):await self.notify_giveaway(r)
                    elif state=='active':
                        # Update only after an entry-edit failure or restart; relative timestamps update in Discord.
                        last=getattr(self,'_campaign_last_refresh',{})
                        self._campaign_last_refresh=last
                        if (now()-last.get(r['id'],datetime.min.replace(tzinfo=timezone.utc))).total_seconds()>120:
                            await self.refresh_giveaway(r);last[r['id']]=now()
                except Exception:log.exception('LiveryLab Kampagne %s konnte nicht synchronisiert werden',item['id'])
    async def list_campaigns(self,i):
        await self.check_price_admin(i)
        rows=await self.db.get('records',f"kind=eq.modules&data->>type=in.({GIVEAWAY},{ANNOUNCEMENT})&order=created_at.desc&limit=20")
        text='\n'.join(f"**{r['data']['title']}** · {r['data']['state']} · <#{r['data']['channel_id']}>\n`{r['id']}`" for r in rows)
        await i.followup.send(text[:1950] or 'Noch keine Kampagnen.',ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
    async def cancel_campaign(self,i,id):
        await self.check_price_admin(i);id=str(uuid.UUID(id))
        async with self.locks.setdefault('campaign:'+id,asyncio.Lock()):
            r=await self.record(id,'modules');d=r['data']
            if d.get('type') not in (GIVEAWAY,ANNOUNCEMENT) or d.get('state') not in ('scheduled','active'):raise ValueError('Nur geplante oder laufende Kampagnen können abgebrochen werden')
            r=await self.save_campaign(r,{**d,'state':'cancelled'})
            if d['type']==GIVEAWAY and d.get('message_id'):await self.refresh_giveaway(r)
        await i.followup.send('Kampagne abgebrochen.',ephemeral=True)
    async def redeem_gift(self,i,code):
        if i.guild_id!=GUILD or i.user.bot:raise ValueError('Nur auf dem LiveryLab-Server verfügbar')
        uid=str(i.user.id);lang='de'
        # Exact JSON key existence, scoped to this winner; no public lookup of other codes.
        rows=await self.fetch_all('records',f"kind=eq.modules&data->>type=eq.{GIVEAWAY}&data->>state=eq.ended&order=id")
        own=[r for r in rows if uid in r['data'].get('winners',{})]
        if not code:
            values=[f"**{PRIZES[r['data']['prize']]}** · {r['data']['winners'][uid]['state']}\n`{r['data']['winners'][uid]['code']}`" for r in own if r['data']['winners'][uid]['state']!='redeemed']
            await i.followup.send((tr('🎁 Deine Gewinncodes (0 €):',lang)+'\n'+'\n'.join(values))[:1900] if values else tr('Du hast aktuell keine offenen Gewinne.',lang),ephemeral=True);return
        code=code.strip().upper()
        r=next((x for x in own if secrets.compare_digest(x['data']['winners'][uid]['code'],code)),None)
        if not r:raise ValueError('Kein gültiger persönlicher Gewinncode gefunden')
        async with self.locks.setdefault('campaign:'+r['id'],asyncio.Lock()):
            r=await self.campaign_record(r['id'],GIVEAWAY);d=r['data'];w=dict(d['winners'][uid])
            if not secrets.compare_digest(w['code'],code):raise ValueError('Gewinncode ungültig')
            if w['state']=='redeemed':raise ValueError('Dieser Gewinn wurde bereits eingelöst')
            prior=await self.db.get('tickets',f"user_id=eq.{uid}&metadata->shop_order->>giveaway_id=eq.{r['id']}&limit=1")
            if prior:
                ticket=prior[0]
            else:
                category,package=gift_package(d['prize'])
                # Ticket creation stores the giveaway reference atomically with the opened ticket.
                ticket=await self.open_ticket(i,category,[('Giveaway','Gewonnene kostenlose Leistung: '+PRIZES[d['prize']])],package=package,giveaway_id=r['id'])
            if not ticket or not ticket.get('id'):raise RuntimeError('Ticket wurde nicht erstellt; der Gewinn bleibt verfügbar')
            w.update(state='redeemed',ticket_id=ticket['id'],redeemed_at=now().isoformat())
            await self.save_campaign(r,{**d,'winners':{**d['winners'],uid:w}})
            await i.followup.send(tr(f"✅ **{PRIZES[d['prize']]}** eingelöst · **0 €**. Ticket: <#{ticket['channel_id']}>",lang),ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
