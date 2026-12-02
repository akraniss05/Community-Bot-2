"""LiveryLab membership gate. Preserve private ACLs and avoid implicit role grants."""
import asyncio, json, logging, secrets
import discord
from features import safe_role
from studio_launch import GUILD, SETTINGS, record_id

log=logging.getLogger('novalab')
MEMBER=1576442818262470857
VERIFY=1576520828546191381
HONEYPOT=1576520827451605216
ENTRY={VERIFY,HONEYPOT}
PANEL=json.loads("{\"embeds\":[{\"title\":\"🛡️ LIVERYLAB | SECURITY GATE\",\"description\":\"**DEIN ZUGANG ZU LIVERYLAB STUDIOS.**\\n\\nSchön, dass du da bist! Bestätige kurz, dass du kein Bot bist, und schalte unsere Community frei.\",\"color\":4798120,\"fields\":[{\"name\":\"01 · ✅ Verifizierung starten\",\"value\":\"Klicke auf den Button und löse eine zufällige, sehr einfache Plusaufgabe.\",\"inline\":false},{\"name\":\"02 · 🔓 Zugang freischalten\",\"value\":\"Nach der richtigen Antwort erhältst du die Mitgliedsrolle. Die Verifizierung verschwindet und unsere Community wird sichtbar.\",\"inline\":false},{\"name\":\"🍯 Sicherheitshinweis\",\"value\":\"Bitte schreibe nicht in den Honeypot. Er dient ausschließlich dem Schutz vor Spam.\",\"inline\":false}],\"footer\":{\"text\":\"LIVERYLAB STUDIOS • Secure Access\"},\"image\":{\"url\":\"https://akraniss05.github.io/NovaLab-Studis-Own-Bot/panels/rules.png\"}}],\"buttons\":[{\"label\":\"Verify\",\"emoji\":\"✅\",\"style\":1,\"action\":\"verify\",\"target\":\"1576442818262470857\"}],\"selects\":[],\"content\":\"\"}")

def math_challenge():
    a,b=1+secrets.randbelow(5),1+secrets.randbelow(5)
    return f'{a} + {b}',a+b

def correct_answer(raw,expected):
    return str(raw).strip()==str(expected)

def gate_plan(channels,everyone):
    # Snapshot before making any changes. Already-private channels never gain member access.
    return sorted([c for c in channels if c.id not in ENTRY and c.permissions_for(everyone).view_channel],key=lambda c:isinstance(c,discord.CategoryChannel))

async def view_permission(c,target,allow):
    ow=c.overwrites_for(target)
    if ow.view_channel is allow:return
    ow.view_channel=allow
    await c.set_permissions(target,overwrite=ow,reason='LiveryLab Verifizierung')

class StudioVerify:
    async def verify_role(self):
        g=self.guild()
        roles=await g.fetch_roles()
        role=next((r for r in roles if r.id==MEMBER),None)
        if not safe_role(role,g,self.config.get('security',{}).get('protected_roles',[])):raise ValueError('Mitgliedsrolle ist nicht sicher zuweisbar')
        return role

    async def studio_verify_setup(self):
        if self.guild_id!=GUILD:return
        settings=await self.record(SETTINGS)
        if settings['data'].get('verify_gate_v1')=='ready':return
        g=self.guild();member=await self.verify_role()
        if not g.me.guild_permissions.manage_channels or not g.me.guild_permissions.manage_roles:raise ValueError('Bot benötigt Kanal- und Rollenverwaltung')
        channels=await g.fetch_channels()
        by_id={c.id:c for c in channels}
        if not all(isinstance(by_id.get(cid),discord.TextChannel) for cid in ENTRY):raise ValueError('Verifizierung oder Honeypot fehlt')
        # Preflight the published verification panel before restricting any public access.
        r=await self.record(record_id(50),'panels');d=r['data']
        if str(d.get('channel_id'))!=str(VERIFY) or not d.get('message_id'):raise ValueError('Verifizierungspanel fehlt')
        msg=await by_id[VERIFY].fetch_message(int(d['message_id']))
        if msg.author.id!=self.user.id:raise ValueError('Fremdes Verifizierungspanel')
        planned=gate_plan(channels,g.default_role)
        for c in planned:
            if c.overwrites_for(member).view_channel is False:raise ValueError(f'Öffentlicher Kanal hat explizites Mitgliedsverbot: {c.name}')
        # A plain new join has only @everyone. Never give the member role to unverified users.
        for cid in ENTRY:
            await view_permission(by_id[cid],g.default_role,True)
        # Only the verification channel disappears; Honeypot remains as requested.
        await view_permission(by_id[VERIFY],member,False)
        new={**d,**PANEL}
        await self.edit_panel(msg,new)
        if new!=d and not await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':new}):raise RuntimeError('Verifizierungspanel gleichzeitig geändert')
        # Process children before categories to retain their individual access rules.
        for c in planned:
            if not c.permissions_for(g.me).administrator and c.overwrites_for(g.me).view_channel is not True:
                await view_permission(c,g.me,True)
            await view_permission(c,member,True)
            await view_permission(c,g.default_role,False)
        # Check actual permissions after edits. No changes were made to originally private channels.
        fresh=await g.fetch_channels()
        visible=[c.id for c in fresh if not isinstance(c,discord.CategoryChannel) and c.permissions_for(g.default_role).view_channel]
        if set(visible)!=ENTRY:raise ValueError(f'Gate nicht vollständig: {visible}')
        for c in fresh:
            if c.id in {x.id for x in planned} and not c.permissions_for(member).view_channel:raise ValueError(f'Mitgliedszugang fehlt: {c.name}')
        settings=await self.record(SETTINGS)
        data=settings['data']
        new={**data,'self_role_ids':[rid for rid in data.get('self_role_ids',[]) if str(rid)!=str(MEMBER)],'verify_gate_v1':'ready'}
        if not await self.db.patch('records',f"id=eq.{SETTINGS}&version=eq.{settings['version']}",{'data':new}):raise RuntimeError('Einstellungen gleichzeitig geändert')
        await self.refresh()
        log.info('LiveryLab Verifizierung: Kanalrechte geprüft und Mathe-Gate aktiv')

    async def studio_math_verify(self,i,target):
        if i.guild_id!=GUILD or i.channel_id!=VERIFY or str(target)!=str(MEMBER) or i.user.bot:raise ValueError('Bitte das Verifizierungspanel verwenden')
        r=await self.record(record_id(50),'panels')
        if not i.message or str(i.message.id)!=str(r['data'].get('message_id')):raise ValueError('Bitte das aktuelle Verifizierungspanel verwenden')
        role=await self.verify_role()
        if role in i.user.roles:
            await i.response.send_message('✅ Du bist bereits verifiziert.',ephemeral=True);return
        question,expected=math_challenge()
        modal=discord.ui.Modal(title='LiveryLab · Sicherheitscheck',timeout=120)
        answer=discord.ui.TextInput(label=f'Was ergibt {question}?',placeholder='Gib das Ergebnis ein',min_length=1,max_length=3,required=True)
        modal.add_item(answer)
        async def submit(j):
            await j.response.defer(ephemeral=True)
            try:
                if j.user.id!=i.user.id or j.guild_id!=GUILD or j.channel_id!=VERIFY:raise ValueError('Diese Aufgabe gehört nicht zu dir')
                if not correct_answer(answer.value,expected):
                    await self.event_log('Verifizierung fehlgeschlagen',{'user_id':str(j.user.id)})
                    await j.followup.send('❌ Das war leider falsch. Klicke erneut auf Verify und versuche es noch einmal.',ephemeral=True);return
                async with self.locks.setdefault(f'verify:{j.user.id}',asyncio.Lock()):
                    role=await self.verify_role()
                    member=await self.guild().fetch_member(j.user.id)
                    if role not in member.roles:
                        await member.add_roles(role,reason='LiveryLab Mathe-Verifizierung')
                        await self.event_log('Mitglied verifiziert',{'user_id':str(member.id)})
                await j.followup.send('✅ Erfolgreich verifiziert! Willkommen bei LiveryLab Studios. 💜',ephemeral=True)
            except Exception as e:await j.followup.send(str(e)[:300],ephemeral=True)
        modal.on_submit=submit
        await i.response.send_modal(modal)
