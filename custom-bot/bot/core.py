"""Pure validation shared by worker and interaction handlers."""
import re
from datetime import datetime, timezone

ACTIONS = {'owner': None, 'admin': None, 'support': {'ticket_close','ticket_reopen','ticket_claim','ticket_release'}, 'editor': {'publish_panel','test_panel','publish_announcement'}}
def allowed(role, action):
    return role in ACTIONS and (ACTIONS[role] is None or action in ACTIONS[role])
def snowflake(value):
    value=str(value)
    if not re.fullmatch(r'[0-9]{15,22}',value): raise ValueError('Ungültige Discord-ID')
    return int(value)
def validate_panel(data):
    embeds=data.get('embeds',[])
    if len(embeds)>10: raise ValueError('Maximal 10 Embeds')
    total=0
    for e in embeds:
        for key,limit in [('title',256),('description',4096)]:
            if len(e.get(key,'') or '')>limit: raise ValueError(f'{key}: maximal {limit} Zeichen')
            total+=len(e.get(key,'') or '')
        fields=e.get('fields',[])
        if len(fields)>25: raise ValueError('Maximal 25 Felder')
        for f in fields:
            if not 1<=len(f.get('name',''))<=256 or not 1<=len(f.get('value',''))<=1024: raise ValueError('Ungültiges Embed-Feld')
            total+=len(f['name'])+len(f['value'])
        for key,inner,limit in [('footer','text',2048),('author','name',256)]:
            val=e.get(key,{}).get(inner,'')
            if len(val)>limit: raise ValueError(f'{key} zu lang')
            total+=len(val)
        for key in ('image','thumbnail'):
            if e.get(key,{}).get('url') and not e[key]['url'].startswith('https://'): raise ValueError('Bilder benötigen HTTPS')
    if total>6000: raise ValueError('Maximal 6000 Embed-Zeichen insgesamt')
    if len(data.get('content',''))>2000: raise ValueError('Maximal 2000 Textzeichen')
    buttons=data.get('buttons',[])
    if len(buttons)>25: raise ValueError('Maximal 25 Buttons')
    for b in buttons:
        if not 1<=len(b.get('label',''))<=80: raise ValueError('Button-Label: 1–80 Zeichen')
        if b.get('action')=='link' and not b.get('url','').startswith('https://'): raise ValueError('Links benötigen HTTPS')
        if b.get('action') not in ('link','ticket','apply','vote','role','verify','review','shop','honeypot','suggest','faq'): raise ValueError('Unbekannte Button-Aktion')
    selects=data.get('selects',[])
    if not isinstance(selects,list) or (len(buttons)+4)//5+len(selects)>5:raise ValueError('Maximal fünf Komponenten-Zeilen')
    seen=set()
    for b in buttons:
        if b.get('action')=='link':continue
        k=(b.get('action'),str(b.get('target','')))
        if not k[1] or len('nova:'+k[0]+':'+k[1])>100:raise ValueError('Ungültiges Button-Ziel')
        if k in seen:raise ValueError('Doppelte Button-Aktion')
        seen.add(k)
    for s in selects:
        if len(s.get('placeholder',''))>150:raise ValueError('Dropdown-Platzhalter zu lang')
        options=s.get('options',[])
        if not 1<=len(options)<=25:raise ValueError('Dropdown benötigt 1–25 Optionen')
        values=set()
        for o in options:
            if not 1<=len(o.get('label',''))<=100 or len(o.get('description',''))>100:raise ValueError('Ungültiger Dropdown-Text')
            if o.get('action') not in ('ticket','apply','role','verify','review','faq'):raise ValueError('Ungültige Dropdown-Aktion')
            v=o['action']+':'+str(o.get('target',''))
            if not o.get('target') or len(v)>100 or v in values:raise ValueError('Ungültiges oder doppeltes Dropdown-Ziel')
            values.add(v)
    if not embeds and not data.get('content') and not buttons and not selects: raise ValueError('Nachricht ist leer')
    return data

def variables(text, member):
    values={'user':member.mention,'username':member.name,'displayname':member.display_name,'userid':str(member.id),'server':member.guild.name,'membercount':str(member.guild.member_count),'avatar':str(member.display_avatar.url),'createdat':member.created_at.isoformat(),'joinedat':member.joined_at.isoformat() if member.joined_at else ''}
    return re.sub(r'\{(\w+)\}',lambda m:values.get(m[1],m[0]),text)

def poll_choices(data, values, roles=()):
    if data.get('ends_at'):
        end=datetime.fromisoformat(data['ends_at'].replace('Z','+00:00'))
        if end.tzinfo is None:raise ValueError('Umfrage-Endzeit benötigt Zeitzone')
        if end<=datetime.now(timezone.utc):raise ValueError('Umfrage beendet')
    if data.get('closed'): raise ValueError('Umfrage beendet')
    required={str(v) for v in data.get('role_ids',[])}
    if required and not required.intersection(map(str,roles)): raise ValueError('Rolle erforderlich')
    choices=sorted(set(int(v) for v in values))
    if not choices or len(choices)>(len(data.get('options',[])) if data.get('multiple') else 1): raise ValueError('Ungültige Anzahl')
    if any(v<0 or v>=len(data.get('options',[])) for v in choices): raise ValueError('Ungültige Antwort')
    return choices
