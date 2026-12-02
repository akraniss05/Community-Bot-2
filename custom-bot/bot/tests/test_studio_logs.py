import unittest,sys
from pathlib import Path
from types import SimpleNamespace as S
from datetime import datetime,timezone
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_logs import route,audit_kind,log_embed,allowed_log_roles
from studio_roles import MOD
class LogsTests(unittest.TestCase):
    def test_routes(self):
        for title,key in [('Ticket 1: close','ticket'),('Ticket 1: Angebot veröffentlicht','shop'),('Honeypot · Nachricht','security'),('Möglicher Raid','security'),('Moderation','mod'),('Nachricht gelöscht','server')]:self.assertEqual(route(title),key)
    def test_audit(self):
        self.assertEqual(audit_kind(S(action=S(name='ban'))),('mod','Bann'))
        entry=S(action=S(name='member_update'),before=S(timed_out_until=None),after=S(timed_out_until=datetime.now(timezone.utc)))
        self.assertEqual(audit_kind(entry),('mod','Timeout / Mute'))
    def test_critical_role_change(self):
        import discord
        entry=S(action=S(name='role_update'),before=S(permissions=discord.Permissions.none()),after=S(permissions=discord.Permissions(administrator=True)))
        self.assertEqual(audit_kind(entry)[0],'security')
    def test_privacy(self):
        e=log_embed({'id':'test','name':'Ticket','data':{'_log_route':'ticket','ticket_id':1,'content':'secret','reason':'private','code':'NOVA-SECRET'}})
        self.assertEqual(len(e.fields),1);self.assertEqual(e.fields[0].value,'1')
        self.assertNotIn(MOD,allowed_log_roles('shop',{}))
        self.assertIn(MOD,allowed_log_roles('mod',{}))
