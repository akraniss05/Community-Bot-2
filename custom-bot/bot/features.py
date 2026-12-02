"""Pure helpers for the single-guild bot. No Discord/DB side effects."""
from datetime import datetime, timezone, timedelta
from core import variables

DANGEROUS_PERMISSIONS = (
    'administrator','manage_guild','manage_roles','manage_channels','manage_webhooks',
    'manage_messages','manage_threads','ban_members','kick_members','moderate_members',
    'mention_everyone','manage_events','manage_nicknames','view_audit_log','manage_expressions',
    'mute_members','deafen_members','move_members'
)
def safe_role(role, guild, protected=()):
    if not role or not guild.me or role.is_default() or role.managed or role >= guild.me.top_role:
        return False
    return str(role.id) not in set(map(str,protected)) and not any(getattr(role.permissions,k,False) for k in DANGEROUS_PERMISSIONS)

def render_variables(value, member):
    if isinstance(value,str): return variables(value,member)
    if isinstance(value,list): return [render_variables(v,member) for v in value]
    if isinstance(value,dict): return {k:render_variables(v,member) for k,v in value.items()}
    return value

def parse_time(value):
    dt=datetime.fromisoformat(str(value).replace('Z','+00:00'))
    if dt.tzinfo is None: raise ValueError('Zeitangabe benötigt Zeitzone (z. B. +01:00)')
    return dt.astimezone(timezone.utc)

def due(value, now=None):
    if not value: return False
    try: return parse_time(value) <= (now or datetime.now(timezone.utc))
    except (ValueError,TypeError): return False

def next_schedule(value, minutes, now=None):
    minutes=int(minutes or 0)
    if not 0<=minutes<=525600 or 0<minutes<5: raise ValueError('Wiederholung: 0 oder 5–525600 Minuten')
    if not minutes: return ''
    now=now or datetime.now(timezone.utc)
    dt=parse_time(value);delta=timedelta(minutes=minutes)
    return (dt+delta*max(1,int((now-dt)//delta)+1)).isoformat()

def normalize_answer(q, raw):
    raw=str(raw).strip()
    if not raw and not q.get('required',True): return ''
    kind=q.get('type','short')
    if kind=='boolean':
        if raw.casefold() not in ('ja','nein'): raise ValueError('Bitte JA oder NEIN eingeben.')
        return raw.casefold().capitalize()
    if kind in ('choice','multi'):
        opts=q.get('options',[])
        if not isinstance(opts,list) or not 1<=len(opts)<=25: raise ValueError('Frage hat keine gültigen Antwortoptionen')
        parts=[v.strip() for v in raw.split(',')] if kind=='multi' else [raw]
        valid={str(v).casefold():str(v) for v in opts}
        if not parts or any(v.casefold() not in valid for v in parts): raise ValueError('Erlaubte Antworten: '+', '.join(map(str,opts))[:250])
        return ', '.join(dict.fromkeys(valid[v.casefold()] for v in parts))
    if q.get('required',True) and not raw:raise ValueError('Pflichtfrage darf nicht leer sein')
    minimum=max(0,int(q.get('min',0)));maximum=min(4000,int(q.get('max',1000)))
    if not minimum<=len(raw)<=maximum:raise ValueError('Antwortlänge außerhalb der Vorgaben')
    return raw

def ticket_transition(status, action):
    allowed={
        'claim':{'open'},'release':{'claimed'},'close':{'open','claimed'},
        'reopen':{'closed'},'archive':{'closed'},
    }
    target={'claim':'claimed','release':'open','close':'closed','reopen':'open','archive':'archived'}
    if action not in allowed: raise ValueError('Unbekannte Ticketaktion')
    if status==target[action]: return False
    if status not in allowed[action]: raise ValueError('Aktion passt nicht zum aktuellen Ticketstatus')
    return True

def application_transition(status, decision):
    if decision not in ('accepted','rejected','question','interview'): raise ValueError('Ungültige Entscheidung')
    if status not in ('submitted','question','interview'): raise ValueError('Bewerbung ist nicht mehr in Prüfung')
    return decision
