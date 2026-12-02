"""Native Components V2 layout for the existing public NovaLab panels."""
import discord
from core import validate_panel
from studio_launch import GUILD, record_id

PANEL_KEYS={'tickets','applications','rules','services','roles','honeypot','verify','portfolio'}
PANEL_IDS=(30,34,72,31,33,35,36,50,51)

def panel_layout(data,personal=False):
    validate_panel(data)
    embeds=data.get('embeds',[])
    if not embeds:raise ValueError('Panel benötigt mindestens einen Abschnitt')
    view=discord.ui.LayoutView(timeout=None)
    for idx,e in enumerate(embeds):
        children=[]
        parts=[]
        if idx==0 and data.get('content'):parts.append(data['content'])
        if e.get('author',{}).get('name'):parts.append('-# '+e['author']['name'])
        if e.get('title'):parts.append('## '+e['title'])
        if e.get('description'):parts.append(e['description'])
        for f in e.get('fields',[]):parts.append('**'+f['name']+'**\n'+f['value'])
        if parts:children.append(discord.ui.TextDisplay('\n\n'.join(parts)))
        if idx==len(embeds)-1:
            # Compact two-button rows, just like the reference. IDs and actions stay unchanged.
            buttons=[]
            for b in data.get('buttons',[]):
                common={'label':'Verify' if data.get('preset_key')=='verify' and b['action']=='verify' else b['label'],'emoji':b.get('emoji') or None}
                if b['action']=='link':item=discord.ui.Button(**common,url=b['url'])
                else:
                    prefix='ll10' if b['action'] in ('ticket','shop') else 'nova'
                    item=discord.ui.Button(**common,custom_id=f"{prefix}:{b['action']}:{b['target']}",style=discord.ButtonStyle(int(b.get('style',1))))
                buttons.append(item)
            for i in range(0,len(buttons),2):children.append(discord.ui.ActionRow(*buttons[i:i+2]))
            for i,s in enumerate(data.get('selects',[])):
                options=[discord.SelectOption(label=o['label'],value=o['action']+':'+o['target'],description=o.get('description') or None,emoji=o.get('emoji') or None) for o in s['options']]
                children.append(discord.ui.ActionRow(discord.ui.Select(custom_id=f'{"ll10" if any(o["action"]=="ticket" for o in s["options"]) else "nova"}:select:{i}',placeholder=s.get('placeholder') or 'Bitte auswählen',options=options)))
        if children:view.add_item(discord.ui.Container(*children,accent_colour=int(e.get('color',0x4936A8))))
    if view.total_children_count>40 or view.content_length()>4000:raise ValueError('Components-V2-Panel überschreitet Discord-Limit')
    return view

class StudioPanelLayout:
    async def edit_panel(self,message,data,*,member=None):
        msg=self.message(data,member)
        if isinstance(msg['view'],discord.ui.LayoutView):
            # V2 cannot carry legacy content/embeds. Never discard unknown attachments.
            if message.attachments:raise ValueError('Panel mit Anhängen benötigt manuelle Migration')
            if not message.flags.components_v2:msg.update(content=None,embeds=[])
        return await message.edit(**msg)

    async def studio_panel_layout_sync(self):
        if self.guild_id!=GUILD:return
        done=getattr(self,'_layout_synced',set())
        self._layout_synced=done
        for n in PANEL_IDS:
            if n in done:continue
            r=await self.record(record_id(n),'panels');d=r['data']
            if not d.get('message_id') or not d.get('channel_id'):continue
            if d.get('retired'):
                if not d.get('remove_message'):continue
                try:
                    c=await self.channel(d['channel_id'])
                    msg=await c.fetch_message(int(d['message_id']))
                    if msg.author.id!=self.user.id:raise ValueError('Fremde Nachricht wird nicht gelöscht')
                    await msg.delete()
                except discord.NotFound:pass
                await self.db.patch('records',f"id=eq.{r['id']}&version=eq.{r['version']}",{'data':{k:v for k,v in d.items() if k not in ('message_id','remove_message')}})
                done.add(n)
                continue
            c=await self.channel(d['channel_id'])
            try:msg=await c.fetch_message(int(d['message_id']))
            except discord.NotFound:
                continue
            if msg.author.id!=self.user.id:raise ValueError('Fremde Nachricht wird nicht bearbeitet')
            await self.edit_panel(msg,d)
            done.add(n)
