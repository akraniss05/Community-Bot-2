"""LiveryLab-only launch refinement. No channel deletion. Exact owned-message cleanup."""
import logging, uuid, asyncio
import discord
from studio_i18n import ticket_lang,localize_embed,localize_view,tr
from core import snowflake
log=logging.getLogger('novalab')
GUILD=1576411358424203418
SETTINGS='ba5e1000-0000-4000-8000-000000000042'
VOTES=1576520852915228693
COMMUNITY=1576520849350074428
REVIEWS=1576520848272003212
# Exact prior assistant-created panels, not user messages.
RETIRE={
53:('1576520864722059274','1576526741780832319'),
54:('1576520874150989834','1576526751431925863'),
55:('1576520875551752204','1576526748194054257'),
56:('1576520876780687380','1576526833732817067'),
57:('1576520881403072723','1576526826707091619'),
58:('1576520887098675321','1576526830662590585'),
59:('1576520888931721286','1576526823276286003'),
60:('1576520890395398164','1576526837197049907'),
39:(str(VOTES),'1576526754669920347'),
}
def record_id(n):return f'ba5e1000-0000-4000-8000-{n:012d}'
def component_ids(components):
    for item in components:
        custom_id=getattr(item,'custom_id',None)
        if custom_id:yield custom_id
        yield from component_ids(getattr(item,'children',()) or ())
def rating_id(guild,ticket):return str(uuid.uuid5(uuid.NAMESPACE_URL,f'novalab-ticket-review:{guild}:{ticket}'))
def rating_target(value):
    ticket,stars=value.split(':')
    if not ticket.isdecimal() or not 1<=int(ticket)<=9223372036854775807 or stars not in '12345' or len(stars)!=1:raise ValueError('Ungültige Bewertung')
    return int(ticket),int(stars)
def public_review_text(review):
    # Never publish comments submitted under the earlier private-feedback contract.
    return str(review.get('feedback') or '').strip()[:1000] if review.get('public_feedback') is True and review.get('consent') is True else ''
def is_shop_ticket(t):
    order=(t.get('metadata') or {}).get('shop_order') or {}
    return order.get('source')=='price_panel' and order.get('product') in ('discord','bot','website','custom') and bool(order.get('package'))
def completed_order(t):
    return is_shop_ticket(t) and bool((t.get('metadata') or {})['shop_order'].get('completed_at'))
class StudioLaunch:
    async def studio_cleanup(self):
        if self.guild_id!=GUILD or not self.config.get('settings',{}).get('studio_cleanup_v2'):return
        for n,(cid,mid) in RETIRE.items():
            r=await self.record(record_id(n));d=r['data']
            if d.get('retired'):continue
            if d.get('channel_id')!=cid or d.get('message_id')!=mid:raise ValueError('Panel wurde verändert; nicht gelöscht')
            c=await self.channel(cid)
            try:m=await c.fetch_message(int(mid))
            except discord.NotFound:pass
            else:
                if m.author.id!=self.user.id:raise ValueError('Fremde Nachricht wird nicht gelöscht')
                await m.delete()
            patch={**d,'retired':True,'previous_message_id':mid}
            patch.pop('message_id',None)
            if n==39:patch['closed']=True
            changed=await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':patch})
            if not changed:raise RuntimeError('Panel-Konfiguration gleichzeitig geändert')
        g=self.guild()
        c=await self.channel(str(VOTES))
        if not isinstance(c,discord.TextChannel) or c.category_id!=COMMUNITY:raise ValueError('Umfragekanal verändert')
        vote_name='📊｜𝘂𝗺𝗳𝗿𝗮𝗴𝗲𝗻'
        if c.name!=vote_name:await c.edit(name=vote_name,topic='Offizielle LiveryLab-Umfragen. Abstimmen über die vom Bot veröffentlichten Optionen.',reason='LiveryLab Community')
        # Only the bot should start official polls; members still vote using components.
        everyone=g.default_role
        perms=c.overwrites_for(everyone)
        if perms.send_messages is not False or perms.create_public_threads is not False or perms.create_private_threads is not False or perms.send_messages_in_threads is not False:
            perms.send_messages=False
            perms.create_public_threads=False
            perms.create_private_threads=False
            perms.send_messages_in_threads=False
            await c.set_permissions(everyone,overwrite=perms,reason='LiveryLab offizielle Umfragen')
        cat=await self.channel(str(COMMUNITY))
        member=g.get_role(1576442818262470857)
        if not member or not isinstance(cat,discord.CategoryChannel) or not cat.permissions_for(member).view_channel:raise ValueError('Community-Kategorie nicht für Mitglieder sichtbar')
        forum_name='💡｜𝘃𝗼𝗿𝘀𝗰𝗵𝗹𝗮̈𝗴𝗲'
        # Idempotency even if a previous create succeeded but saving the result failed.
        channels=await g.fetch_channels()
        forums=[ch for ch in channels if isinstance(ch,discord.ForumChannel) and ch.category_id==COMMUNITY and ch.name==forum_name]
        if len(forums)>1:raise ValueError('Mehrere Vorschlagsforen vorhanden')
        if forums:forum=forums[0]
        else:
            if 'COMMUNITY' not in g.features:
                r=await self.record(SETTINGS)
                if r['data'].get('forum_setup_status')!='community_required':
                    await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**r['data'],'forum_setup_status':'community_required','vote_channel_id':str(VOTES)}})
                    log.warning('Vorschlagsforum benötigt Discord Community. Bitte Community aktivieren.')
                return
            ow={g.default_role:discord.PermissionOverwrite(view_channel=False),member:discord.PermissionOverwrite(view_channel=True,read_message_history=True,send_messages=True,send_messages_in_threads=True,add_reactions=True),g.me:discord.PermissionOverwrite(view_channel=True,send_messages=True,read_message_history=True,manage_threads=True)}
            forum=await g.create_forum(forum_name,category=cat,position=max([ch.position for ch in channels if getattr(ch,'category_id',None)==COMMUNITY and not isinstance(ch,discord.VoiceChannel)]+[0])+1,topic='Erstelle einen Beitrag für deine Idee. Beschreibe sie klar und stimme mit 👍 oder 👎 über andere Vorschläge ab. Keine privaten Daten oder Werbung.',overwrites=ow,default_reaction_emoji='👍',available_tags=[discord.ForumTag(name='Bot'),discord.ForumTag(name='Website'),discord.ForumTag(name='Discord'),discord.ForumTag(name='Sonstiges')],slowmode_delay=30,reason='LiveryLab Vorschläge')
        r=await self.record(SETTINGS)
        changed=await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{r['version']}",{'data':{**r['data'],'studio_cleanup_v2':False,'forum_setup_status':'ready','suggestion_forum_id':str(forum.id),'vote_channel_id':str(VOTES)}})
        if not changed:raise RuntimeError('Einstellungen gleichzeitig geändert')
        log.info('LiveryLab cleanup complete; forum %s',forum.id)
    async def on_thread_create(self,thread):
        if thread.guild.id!=GUILD:return
        fid=self.config.get('settings',{}).get('suggestion_forum_id')
        if not fid or str(thread.parent_id)!=str(fid):return
        try:
            starter=await thread.fetch_message(thread.id)
            for emoji in ('👍','👎'):await starter.add_reaction(emoji)
        except discord.HTTPException:log.exception('Vorschlagsreaktionen konnten nicht gesetzt werden')
    async def ticket_review_prompt(self,c,t):
        if self.guild_id!=GUILD or not completed_order(t) or t['status'] not in ('open','claimed','closed'):return
        meta=dict(t.get('metadata') or {})
        if meta.get('ticket_review') or meta.get('review_prompt_id') or meta.get('review_skipped'):return
        # Recover an already-sent prompt if the message succeeded before a restart.
        async for msg in c.history(limit=50):
            if msg.author.id==self.user.id and f"nova:ticket_rating:{t['id']}:1" in component_ids(msg.components):
                meta['review_prompt_id']=str(msg.id);await self.db.patch('tickets',f"id=eq.{t['id']}",{'metadata':meta});return
        view=discord.ui.View(timeout=None)
        for stars in range(1,6):
            view.add_item(discord.ui.Button(label=f'{stars} ★',style=discord.ButtonStyle.secondary,custom_id=f"nova:ticket_rating:{t['id']}:{stars}"))
        if (meta.get('shop_order') or {}).get('auto_close'):
            view.add_item(discord.ui.Button(label='Ohne Bewertung schließen',style=discord.ButtonStyle.secondary,custom_id=f"nova:order_review_skip:{t['id']}",row=1))
        embed=discord.Embed(title='⭐ Wie zufrieden bist du mit deiner Bestellung?',description='Deine Bestellung wurde abgeschlossen. Bei der neuen Bestellsteuerung schließt das Ticket nach Bewertung, Überspringen oder nach 24 Stunden automatisch. Wähle freiwillig 1–5 Sterne. Beim Absenden werden deine Sterne und dein freiwilliger Review-Text anonym im Bewertungskanal veröffentlicht. Bitte keine persönlichen Daten oder vertraulichen Projektinhalte angeben.',color=9133302)
        customer=discord.Object(id=int(t['user_id']))
        msg=await c.send(content=f'<@{customer.id}>',embed=localize_embed(embed,ticket_lang(t)),view=localize_view(view,ticket_lang(t)),allowed_mentions=discord.AllowedMentions(users=[customer],roles=False,everyone=False))
        meta['review_prompt_id']=str(msg.id)
        await self.db.patch('tickets',f"id=eq.{t['id']}",{'metadata':meta})
        await self.event_log('Bewertungsanfrage gesendet',{'ticket_id':t['id'],'user_id':str(t['user_id']),'message_id':str(msg.id)})
    async def ticket_review_retry(self):
        if self.guild_id!=GUILD:return
        rows=await self.db.get('tickets','status=in.(open,claimed,closed)&metadata->shop_order->>completed_at=not.is.null&metadata->>review_prompt_id=is.null&metadata->>ticket_review=is.null&limit=20')
        for t in rows:
            async with self.locks.setdefault(f"ticket-action:{t['id']}",asyncio.Lock()):
                current=(await self.db.get('tickets',f"id=eq.{t['id']}&limit=1"))[0]
                try:await self.ticket_review_prompt(await self.channel(current['channel_id']),current)
                except Exception:log.exception('Bewertungsanfrage konnte nicht zugestellt werden')
    async def ticket_rating(self,i,target):
        if self.guild_id!=GUILD or i.guild_id!=GUILD:raise ValueError('Falscher Server')
        tid,stars=rating_target(target)
        rows=await self.db.get('tickets',f'id=eq.{tid}&limit=1')
        if not rows:raise ValueError('Ticket nicht gefunden')
        t=rows[0]
        if not completed_order(t):raise ValueError('Nur abgeschlossene Bestellungen aus dem Preis-Panel können bewertet werden')
        if str(i.user.id)!=str(t['user_id']) or str(i.channel_id)!=str(t['channel_id']) or t['status'] not in ('open','claimed','closed'):raise ValueError('Nur der Kunde einer abgeschlossenen eigenen Bestellung darf bewerten')
        if (t.get('metadata') or {}).get('ticket_review') or (t.get('metadata') or {}).get('review_skipped'):raise ValueError('Bewertung bereits abgeschlossen oder übersprungen')
        lang='de'
        modal=discord.ui.Modal(title=tr(f'{stars}/5 · Öffentliche Bewertung',lang))
        feedback=discord.ui.TextInput(label=tr('Öffentlicher Review (optional)',lang),placeholder=tr('Deine Erfahrung mit LiveryLab. Wird anonym veröffentlicht.',lang),style=discord.TextStyle.paragraph,max_length=1000,required=False)
        modal.add_item(feedback)
        async def submit(interaction):
            await interaction.response.defer(ephemeral=True)
            async with self.locks.setdefault(f'ticket-action:{tid}',asyncio.Lock()):
                try:
                    if interaction.user.id!=i.user.id or interaction.guild_id!=GUILD:raise ValueError('Falscher Benutzer oder Server')
                    current=(await self.db.get('tickets',f'id=eq.{tid}&limit=1'))[0]
                    if not completed_order(current) or current['status'] not in ('open','claimed','closed') or str(current['user_id'])!=str(interaction.user.id) or str(interaction.channel_id)!=str(current['channel_id']):raise ValueError('Ticket nicht mehr abgeschlossen')
                    meta=dict(current.get('metadata') or {})
                    if meta.get('ticket_review') or meta.get('review_skipped'):raise ValueError('Bewertung bereits abgeschlossen oder übersprungen')
                    meta['ticket_review']={'stars':stars,'feedback':feedback.value.strip(),'consent':True,'public_feedback':True,'state':'pending'}
                    changed=await self.db.patch('tickets',f"id=eq.{tid}&status=eq.{current['status']}&metadata->>ticket_review=is.null",{'metadata':meta})
                    if not changed:raise ValueError('Ticket wurde gleichzeitig verändert')
                    await self.event_log('Bewertung eingereicht',{'ticket_id':tid,'user_id':str(interaction.user.id),'stars':stars})
                    await interaction.followup.send(tr('Danke! Deine Sterne und dein Review werden anonym im Bewertungskanal veröffentlicht.',lang),ephemeral=True)
                except Exception as e:
                    await interaction.followup.send(str(e)[:300],ephemeral=True);return
            try:await self.ticket_review_publish(tid)
            except Exception:log.exception('Bewertung konnte nicht sofort veröffentlicht werden')
        modal.on_submit=submit
        await i.response.send_modal(modal)
    async def ticket_review_publish(self,tid=None):
        if self.guild_id!=GUILD:return
        query='metadata->ticket_review->>state=in.(pending,sending,needs_review)&status=in.(open,claimed,closed,archived)&order=id&limit=50'
        if tid is not None:query+=f'&id=eq.{int(tid)}'
        rows=await self.db.get('tickets',query)
        if not rows:return
        c=await self.channel(str(REVIEWS))
        from studio_verify import MEMBER
        member=self.guild().get_role(MEMBER)
        if not member or not isinstance(c,discord.TextChannel) or not c.permissions_for(member).view_channel:raise ValueError('Bewertungskanal nicht für Mitglieder verfügbar')
        perms=c.permissions_for(c.guild.me)
        if not perms.send_messages or not perms.embed_links or not perms.read_message_history:raise ValueError('Bot benötigt Schreib-, Embed- und Leserechte im Bewertungskanal')
        for t in rows:
            async with self.locks.setdefault(f"ticket-action:{t['id']}",asyncio.Lock()):
                try:
                    found=await self.db.get('tickets',f"id=eq.{t['id']}&limit=1")
                    if not found:continue
                    current=found[0];meta=dict(current.get('metadata') or {});review=dict(meta.get('ticket_review') or {})
                    if not completed_order(current) or review.get('state') not in ('pending','sending','needs_review') or review.get('consent') is not True:continue
                    stars=int(review['stars'])
                    if stars not in range(1,6):continue
                    rid=rating_id(GUILD,t['id']);service=str(meta['shop_order']['package'])
                    feedback=public_review_text(review)
                    # Stable, anonymous marker allows recovery after a successful Discord send.
                    marker='LiveryLab · Verifizierte Bestellung · '+rid[:16]
                    msg=None
                    if review.get('message_id'):
                        try:msg=await c.fetch_message(snowflake(review['message_id']))
                        except discord.NotFound:pass
                        if msg is not None and (msg.author.id!=self.user.id or not any(e.title=='⭐ Neue Kundenbewertung' for e in msg.embeds)):raise ValueError('Bewertungsnachricht konnte nicht eindeutig geprüft werden')
                    if msg is None and review['state']!='pending':
                        async for candidate in c.history(limit=200):
                            if candidate.author.id==self.user.id and any(e.footer.text==marker for e in candidate.embeds):
                                msg=candidate;break
                        if msg is None:
                            # Unknown outcome of an earlier send: never create duplicate public reviews.
                            continue
                    if msg is None:
                        review['state']='sending';meta['ticket_review']=review
                        if not await self.db.patch('tickets',f"id=eq.{t['id']}&metadata->ticket_review->>state=eq.pending",{'metadata':meta}):continue
                        embed=discord.Embed(title='⭐ Neue Kundenbewertung',description='**'+'⭐'*stars+'**\n\n'+f'{stars}/5 Sterne · {discord.utils.escape_mentions(service)}\nAnonyme Bewertung nach abgeschlossenem Ticket.',color=9133302).set_footer(text=marker)
                        if feedback:embed.add_field(name='💬 Review',value=discord.utils.escape_mentions(feedback)[:1024],inline=False)
                        try:msg=await c.send(embed=embed,allowed_mentions=discord.AllowedMentions.none())
                        except (discord.Forbidden,discord.NotFound):
                            # Definitive rejection: allow retry when permissions are repaired.
                            review['state']='pending';meta['ticket_review']=review
                            await self.db.patch('tickets',f"id=eq.{t['id']}&metadata->ticket_review->>state=eq.sending",{'metadata':meta})
                            raise
                    review.update(message_id=str(msg.id),state='sending');meta['ticket_review']=review
                    if not await self.db.patch('tickets',f"id=eq.{t['id']}",{'metadata':meta}):raise RuntimeError('Bewertungsnachricht nicht gespeichert')
                    # Idempotent database write; recover even if the previous upsert failed.
                    await self.db.insert('public_reviews',{'id':rid,'service':service,'stars':stars,'feedback':feedback,'display_name':'Anonym'},True)
                    review['state']='published';meta['ticket_review']=review
                    if not await self.db.patch('tickets',f"id=eq.{t['id']}&metadata->ticket_review->>state=eq.sending",{'metadata':meta}):raise RuntimeError('Bewertungsstatus nicht gespeichert')
                    self._rating_stats_dirty=True
                    await self.event_log('Bewertung veröffentlicht',{'ticket_id':t['id'],'stars':stars,'status':'published'})
                except Exception:
                    log.exception('Bewertung %s Veröffentlichung ausstehend',t['id'])
                    await self.event_log('Bot-Fehler · Bewertung',{'ticket_id':t['id'],'module':'ticket_review_publish','error_type':'ReviewDelivery'})

    async def studio_review_reset_cleanup(self):
        if self.guild_id!=GUILD:return
        rows=await self.db.get('tickets','metadata->ticket_review->>state=eq.reset&metadata->ticket_review->>cleanup_requested=eq.true&limit=20')
        for t in rows:
            async with self.locks.setdefault(f"ticket-action:{t['id']}",asyncio.Lock()):
                current=(await self.db.get('tickets',f"id=eq.{t['id']}&limit=1"))[0]
                meta=dict(current.get('metadata') or {});review=dict(meta.get('ticket_review') or {})
                if review.get('state')!='reset' or not review.get('cleanup_requested'):continue
                c=await self.channel(str(REVIEWS))
                try:msg=await c.fetch_message(snowflake(review['message_id']))
                except discord.NotFound:pass
                else:
                    if msg.author.id!=self.user.id or not any(e.title=='⭐ Neue Kundenbewertung' for e in msg.embeds):raise ValueError('Bewertungsnachricht konnte nicht eindeutig geprüft werden')
                    await msg.delete()
                review['cleanup_requested']=False;meta['ticket_review']=review
                await self.db.patch('tickets',f"id=eq.{t['id']}&metadata->ticket_review->>state=eq.reset",{'metadata':meta})
    async def studio_public_stats(self):
        if self.guild_id!=GUILD or getattr(self,'_public_channels_ready',False):return
        g=self.guild()
        member=g.get_role(1576442818262470857)
        customer=g.get_role(1576442814911225967)
        if not member or not customer:raise ValueError('Mitglieds- oder Kundenrolle fehlt')
        # Existing channels only: preserve unrelated overwrites and never delete a channel.
        async def set_access(c,role,**values):
            ow=c.overwrites_for(role)
            if any(getattr(ow,k)!=v for k,v in values.items()):
                for k,v in values.items():setattr(ow,k,v)
                await c.set_permissions(role,overwrite=ow,reason='LiveryLab Kanal-Einrichtung')
        support=await self.channel('1576706835258548294')
        if not isinstance(support,discord.TextChannel):raise ValueError('Kunden-Supportkanal fehlt')
        await set_access(support,g.default_role,view_channel=False)
        await set_access(support,customer,view_channel=True,read_message_history=True)
        reviews=await self.channel(str(REVIEWS))
        if not isinstance(reviews,discord.TextChannel):raise ValueError('Bewertungskanal fehlt')
        await set_access(reviews,g.default_role,view_channel=False,send_messages=False)
        await set_access(reviews,member,view_channel=True,read_message_history=True,send_messages=False)
        await set_access(reviews,g.me,view_channel=True,send_messages=True,embed_links=True,read_message_history=True)
        stats=await self.channel('1576520829359886448')
        if not isinstance(stats,discord.CategoryChannel):raise ValueError('Statistikkategorie fehlt')
        await set_access(stats,member,view_channel=True)
        for cid in ('1576520831234867200','1576520832354881576','1576520834498039865'):
            c=await self.channel(cid)
            if not isinstance(c,discord.VoiceChannel) or c.category_id!=stats.id:raise ValueError('Statistikkanal nicht eindeutig')
            await set_access(c,g.default_role,view_channel=False,connect=False)
            await set_access(c,member,view_channel=True,connect=False)
        self._public_channels_ready=True
        self.last_stats=-1e9
        log.info('LiveryLab Kunden-Support, Bewertungen und Statistikkanäle eingerichtet')
