"""Developer-only order controls and per-developer queues."""
import asyncio,logging
from datetime import datetime,timezone,timedelta
import discord
from studio_i18n import tr
from studio_launch import GUILD,SETTINGS,is_shop_ticket,completed_order
from studio_orders import paid_order
from studio_roles import DEV,DEV_TEAM
from studio_store import info,now,progress,stage,order_number,queue_positions
log=logging.getLogger('novalab')
class StudioDeveloper:
    async def store_developer(self,member,t=None):
        if member.bot:return False
        if await self.ticket_admin(member):return True
        ranks=(await self.record(SETTINGS))['data'].get('studio_rank_ids',{})
        ids={str(DEV),str(DEV_TEAM),str(ranks.get('Trial Developer')),str(ranks.get('Head Developer'))}
        return bool(ids.intersection(str(r.id) for r in member.roles)) and (t is None or (await self.channel(t['channel_id'])).permissions_for(member).view_channel)
    async def shop_dev_access(self,c):
        ranks=(await self.record(SETTINGS))['data'].get('studio_rank_ids',{})
        ids={str(DEV),str(DEV_TEAM),str(ranks.get('Trial Developer')),str(ranks.get('Head Developer'))}
        for role in await self.guild().fetch_roles():
            if str(role.id) not in ids or role.is_default():continue
            ow=c.overwrites_for(role)
            if ow.view_channel is not True or ow.send_messages is not True or ow.read_message_history is not True:
                ow.view_channel=True;ow.send_messages=True;ow.read_message_history=True
                await c.set_permissions(role,overwrite=ow,reason='NovaLab Developer-Aufträge')
    async def store_queue_refresh(self):
        if self.guild_id!=GUILD:return
        rows=await self.store_orders(True);positions=queue_positions(rows)
        for row in rows:
            expected=positions.get(row['id'])
            if info(row).get('queue_position')==expected:continue
            async with self.locks.setdefault(f"ticket-action:{row['id']}",asyncio.Lock()):
                current=(await self.db.get('tickets',f"id=eq.{row['id']}&limit=1"))[0]
                if info(current).get('developer_id')!=info(row).get('developer_id') or current['status']!=row['status'] or completed_order(current):continue
                o=dict(info(current));o['queue_position']=expected
                await self.order_update(current,o)
    async def store_queue(self,i):
        member=await self.guild().fetch_member(i.user.id)
        if not await self.store_developer(member):raise ValueError('Nur Developer und Administration')
        rows=[t for t in await self.store_orders(True) if not completed_order(t)]
        pos=queue_positions(rows);own=[t for t in rows if str(info(t).get('developer_id'))==str(member.id)]
        if not await self.ticket_admin(member):rows=own
        rows=sorted(rows,key=lambda t:(str(info(t).get('developer_id') or '~'),pos.get(t['id'],999)))
        text='\n\n'.join(f"**{order_number(t)}** · {info(t)['package']}\n"+(f"<@{info(t)['developer_id']}> · Platz {pos[t['id']]}" if t['id'] in pos else 'Nicht zugewiesen')+f" · {stage(t)}" for t in rows[:20])
        await i.followup.send(embed=discord.Embed(title='📋 Entwickler-Warteschlange',description=f"**Deine offenen Aufträge: {len(own)}**\n\n"+(text[:3500] or 'Keine offenen Aufträge.'),color=0x6366F1),ephemeral=True,allowed_mentions=discord.AllowedMentions.none())
    async def shop_developer_menu(self,i,tid):
        await i.response.defer(ephemeral=True)
        t=await self.interaction_ticket(i,int(tid));member=await self.guild().fetch_member(i.user.id)
        if not is_shop_ticket(t) or not await self.store_developer(member,t):raise ValueError('Nur Developer oder Administration')
        o=info(t);admin=await self.ticket_admin(member);mine=str(o.get('developer_id'))==str(member.id)
        view=discord.ui.View(timeout=None);active=t['status'] in ('open','claimed') and not completed_order(t)
        for label,target,style,disabled in [('Auftrag übernehmen','take',1,not active or bool(o.get('developer_id'))),('Geld anfordern','request',1,not active or not (mine or admin) or not o.get('ready_at') or bool(o.get('payment_requested_at'))),('Als erledigt markieren','ready',3,not active or not (mine or admin) or bool(o.get('payment_requested_at'))),('Geld erhalten','money',3,not active or not (mine or admin) or not o.get('payment_requested_at') or paid_order(t)),('Übergabe abgeschlossen','deliver',3,not active or not (mine or admin) or not paid_order(t)),('Ticket schließen','close',4,not active or not (mine or admin))]:
            view.add_item(discord.ui.Button(label=label,style=discord.ButtonStyle(style),custom_id=f'll10:order_dev:{tid}:{target}',disabled=disabled))
        await i.followup.send(embed=discord.Embed(title='🧑‍💻 DEVELOPER WORKSPACE',description=f"**{order_number(t)}**\n\n{stage(t)} · **{progress(t)} %**\n\nWarteschlange: **{o.get('developer_queue_position') or '—'}**\n\nAngebot: /offer · Zahlungsaufforderung: /payment",color=0x6366F1),view=view,ephemeral=True)
    async def shop_dev_action(self,i,target):
        tid,action=target.split(':',1);tid=int(tid)
        t=await self.interaction_ticket(i,tid);member=await self.guild().fetch_member(i.user.id)
        if not is_shop_ticket(t) or not await self.store_developer(member,t) or (str(t['user_id'])==str(member.id) and member.id!=self.guild().owner_id):raise ValueError('Keine Entwicklerberechtigung')
        if action=='take':
            await i.response.defer(ephemeral=True)
            async with self.locks.setdefault(f'ticket-action:{tid}',asyncio.Lock()):
                t=await self.interaction_ticket(i,tid);o=dict(info(t))
                if t['status'] not in ('open','claimed') or completed_order(t) or o.get('developer_id'):raise ValueError('Auftrag bereits vergeben oder geschlossen')
                o.update(developer_id=str(member.id),developer_assigned_at=now().isoformat());await self.order_update(t,o)
                await self.event_log('Bestellung · Entwickler zugewiesen',{'ticket_id':tid,'actor_id':str(member.id),'developer_id':str(member.id)})
            await self.studio_developer_queue_sync()
            current=(await self.db.get('tickets',f'id=eq.{tid}&limit=1'))[0]
            await self.order_notify(current,'Ein Developer hat deinen Auftrag übernommen.')
            await i.followup.send(f"✅ Auftrag übernommen · Platz {info(current).get('developer_queue_position','—')} in deiner Warteschlange.",ephemeral=True);return
        if str(info(t).get('developer_id'))!=str(member.id) and not await self.ticket_admin(member):raise ValueError('Nur der zugewiesene Developer oder Administration')
        if action=='edit':raise ValueError('Fortschrittsverwaltung wurde entfernt')
        if action=='legacy_edit':
            modal=discord.ui.Modal(title='Fortschritt & Status')
            pct=discord.ui.TextInput(label='Fortschritt (0–100)',default=str(progress(t)),max_length=3)
            status=discord.ui.TextInput(label='Status: working / waiting / paused',default='working',max_length=12)
            note=discord.ui.TextInput(label='Update für den Kunden',style=discord.TextStyle.paragraph,max_length=800,required=False)
            for x in (pct,status,note):modal.add_item(x)
            async def submit(j):
                await j.response.defer(ephemeral=True)
                try:await self.order_progress(j,int(pct.value),note.value,{'working':'development','waiting':'waiting','paused':'paused'}.get(status.value.strip().lower(),status.value.strip().lower()))
                except Exception as e:await j.followup.send(str(e)[:400],ephemeral=True)
            modal.on_submit=submit;await i.response.send_modal(modal);return
        if action=='ready':
            await i.response.defer(ephemeral=True);await self.order_progress(i,100,'Entwicklung abgeschlossen. Die Vorschau und Abnahme können beginnen.','ready',ticket_id=tid);return
        if action=='request':
            await i.response.defer(ephemeral=True)
            await self.order_payment_request(i,'Gift Card',ticket_id=tid);return
        if action=='money':
            if await self.is_owner_member(member):await self.ticket_special(i,'payment',str(tid));return
            await i.response.defer(ephemeral=True)
            async with self.locks.setdefault(f'ticket-action:{tid}',asyncio.Lock()):
                current=await self.interaction_ticket(i,tid);o=dict(info(current))
                if completed_order(current) or paid_order(current) or not o.get('payment_requested_at') or not o.get('ready_at') or current['status'] not in ('open','claimed') or str(o.get('developer_id'))!=str(member.id) and not await self.ticket_admin(member):raise ValueError('Keine Zahlungsbestätigung möglich')
                if o.get('payment_check_requested'):raise ValueError('Owner wurde bereits informiert')
                v=discord.ui.View(timeout=None);v.add_item(discord.ui.Button(label='Geld erhalten – Owner bestätigen',style=discord.ButtonStyle.success,custom_id=f'll10:ticket_payment:{tid}'))
                await (await self.channel(current['channel_id'])).send(content=f'<@{self.guild().owner_id}>',embed=discord.Embed(title='💳 Zahlung prüfen',description='Developer meldet einen Zahlungseingang. Nur der Owner darf den Zahlungseingang bestätigen. Die Übergabe wird danach separat abgeschlossen.',color=0xF59E0B),view=v,allowed_mentions=discord.AllowedMentions(users=[discord.Object(id=self.guild().owner_id)],roles=False,everyone=False))
                o['payment_check_requested']=now().isoformat();await self.order_update(current,o)
                await self.event_log('Bestellung · Zahlungsprüfung angefragt',{'ticket_id':tid,'actor_id':str(member.id),'status':'ausstehend'})
            await i.followup.send(tr('Owner wurde zur Zahlungsprüfung aufgefordert.','de'),ephemeral=True);return
        if action=='deliver':await self.ticket_special(i,'complete',str(tid));return
        if action in ('close','close_confirm'):
            await i.response.defer(ephemeral=True)
            if paid_order(t) and not completed_order(t):raise ValueError('Bezahlten Auftrag zuerst übergeben und abschließen')
            if action=='close':
                v=discord.ui.View(timeout=None);v.add_item(discord.ui.Button(label='Schließung bestätigen',style=discord.ButtonStyle.danger,custom_id=f'll10:order_dev:{tid}:close_confirm'))
                await i.followup.send('Bestellung schließen? Das Transkript bleibt erhalten.',view=v,ephemeral=True);return
            async with self.locks.setdefault(f'ticket-action:{tid}',asyncio.Lock()):
                t=await self.interaction_ticket(i,tid)
                if str(info(t).get('developer_id'))!=str(member.id) and not await self.ticket_admin(member):raise ValueError('Keine Berechtigung')
                if paid_order(t) and not completed_order(t):raise ValueError('Bezahlten Auftrag zuerst übergeben')
                await self._ticket_action(tid,'close',None,'Entwickler-Schließung')
            await i.followup.send(tr('Ticket geschlossen.','de'),ephemeral=True);return
        raise ValueError('Unbekannte Aktion')
    async def shop_auto_close(self):
        if self.guild_id!=GUILD:return
        rows=await self.db.get('tickets','status=in.(open,claimed)&metadata->shop_order->>auto_close=eq.true&metadata->shop_order->>completed_at=not.is.null&limit=50')
        for row in rows:
            async with self.locks.setdefault(f"ticket-action:{row['id']}",asyncio.Lock()):
                try:
                    t=(await self.db.get('tickets',f"id=eq.{row['id']}&limit=1"))[0];o=info(t);meta=t['metadata']
                    if t['status'] not in ('open','claimed') or not completed_order(t):continue
                    review=meta.get('ticket_review') or {}
                    if review and review.get('state') not in ('published','reset'):continue
                    if not review and not meta.get('review_skipped') and now()<datetime.fromisoformat(o['completed_at'])+timedelta(hours=24):continue
                    await self._ticket_action(t['id'],'close',None,'Automatisch nach Bestellabschluss / Bewertung')
                except Exception:log.exception('Automatische Bestellschließung ausstehend')
    async def shop_review_skip(self,i,tid):
        await i.response.defer(ephemeral=True)
        async with self.locks.setdefault(f'ticket-action:{int(tid)}',asyncio.Lock()):
            t=await self.interaction_ticket(i,int(tid))
            if str(i.user.id)!=str(t['user_id']) or not completed_order(t):raise ValueError('Nur der Kunde')
            if t['metadata'].get('ticket_review'):raise ValueError('Bewertung bereits abgegeben')
            if not await self.db.patch('tickets',f"id=eq.{int(tid)}",{'metadata':{**t['metadata'],'review_skipped':True}}):raise ValueError('Bestellung geändert')
        await self.event_log('Bewertung übersprungen',{'ticket_id':int(tid),'user_id':str(i.user.id)})
        await i.followup.send(tr('Bewertung übersprungen. Dein Ticket wird automatisch geschlossen.','de'),ephemeral=True)
