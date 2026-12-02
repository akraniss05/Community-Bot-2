import unittest,sys
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_verify import math_challenge,correct_answer,gate_plan,ENTRY,PANEL
from core import validate_panel
class VerifyTests(unittest.TestCase):
    def test_math(self):
        for _ in range(100):
            q,a=math_challenge()
            x,y=map(int,q.split(' + '))
            self.assertTrue(1<=x<=5 and 1<=y<=5)
            self.assertEqual(a,x+y)
            self.assertTrue(correct_answer(f' {a} ',a))
            self.assertFalse(correct_answer(str(a+1),a))
    def test_gate_preserves_private(self):
        def channel(cid,public):
            return SimpleNamespace(id=cid,permissions_for=lambda role:SimpleNamespace(view_channel=public))
        channels=[channel(1,True),channel(2,False),*[channel(cid,True) for cid in ENTRY]]
        self.assertEqual([x.id for x in gate_plan(channels,None)],[1])
    def test_panel(self):
        validate_panel(PANEL)
        self.assertEqual(PANEL['buttons'][0]['action'],'verify')
