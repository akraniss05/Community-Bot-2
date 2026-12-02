import unittest,sys
from pathlib import Path
from types import SimpleNamespace as S
from unittest.mock import AsyncMock
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import discord
from studio_security import StudioSecurity,classify_audit,PANEL,PANEL_ID,HONEYPOT
from core import validate_panel
class SecurityTests(unittest.IsolatedAsyncioTestCase):
    def test_audit(self):
        entry=S(action=S(name='channel_delete'))
        self.assertEqual(classify_audit(entry),('channel_delete',False))
        entry=S(action=S(name='role_update'),before=S(permissions=discord.Permissions.none()),after=S(permissions=discord.Permissions(administrator=True)))
        self.assertEqual(classify_audit(entry),('role_update',True))
        entry=S(action=S(name='member_role_update'),before=S(roles=[]),after=S(roles=[S(id=12)]))
        self.assertEqual(classify_audit(entry,[S(id=12,permissions=discord.Permissions(administrator=True))]),('member_role_update',True))
        self.assertIsNone(classify_audit(S(action=S(name='message_delete'))))
    def test_panel(self):
        validate_panel(PANEL)
        self.assertEqual(PANEL['buttons'][0]['action'],'honeypot')
    async def test_delete_owner_staff_and_other_bots(self):
        bot=S(user=S(id=1),security_enabled=lambda _:True,honeypot_event=AsyncMock())
        for uid,isbot in [(2,False),(3,False),(4,True),(1,True)]:
            m=S(id=99,channel=S(id=HONEYPOT),author=S(id=uid,bot=isbot),delete=AsyncMock())
            self.assertTrue(await StudioSecurity.studio_honeypot_message(bot,m))
            m.delete.assert_awaited_once()
        panel=S(id=PANEL_ID,channel=S(id=HONEYPOT),author=S(id=1),delete=AsyncMock())
        self.assertTrue(await StudioSecurity.studio_honeypot_message(bot,panel))
        panel.delete.assert_not_awaited()
        other=S(channel=S(id=42),delete=AsyncMock())
        self.assertFalse(await StudioSecurity.studio_honeypot_message(bot,other))
        other.delete.assert_not_awaited()
