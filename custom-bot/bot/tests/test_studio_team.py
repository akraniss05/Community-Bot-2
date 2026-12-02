import unittest,sys
from pathlib import Path
from types import SimpleNamespace as S
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_team import roster_groups,roster_cards,FORMS,PANEL
from studio_launch import record_id
from core import validate_panel
class TeamTests(unittest.TestCase):
    def test_promoted_member_once(self):
        order=[3,2,1,4]
        members=[S(id=100,bot=False,roles=[S(id=1),S(id=2)]),S(id=101,bot=False,roles=[S(id=1)]),S(id=102,bot=True,roles=[S(id=3)])]
        self.assertEqual(roster_groups(members,order),{'2':['100'],'1':['101']})
        members[1].roles=[S(id=3),S(id=1)]
        self.assertEqual(roster_groups(members,order),{'3':['101'],'2':['100']})
        self.assertNotIn('Empty',roster_cards(roster_groups(members,order),{'3':'High','2':'Mid','1':'Low','4':'Empty'})[0])
    def test_application_roles(self):
        self.assertEqual(FORMS[record_id(21)],'Trial Supporter')
        self.assertEqual(FORMS[record_id(23)],'Trial Developer')
        self.assertEqual(FORMS[record_id(24)],'Content Creator')
        self.assertEqual(FORMS[record_id(25)],'Partner')
        self.assertNotIn(record_id(22),FORMS)
        validate_panel(PANEL)

    def test_role_color_pages(self):
        from studio_team import roster_color_pages
        self.assertEqual(roster_color_pages({'1':['42']},{'1':S(colour=S(value=0xD7263D))})[0][0],(0xD7263D,'### <@&1> · 1\n• <@42>'))
