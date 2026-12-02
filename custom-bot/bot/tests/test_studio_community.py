import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_community import COMMUNITY,ROLE_SPECS
from core import validate_panel
class CommunityTests(unittest.TestCase):
    def test_panels(self):
        for key,panel in COMMUNITY.items():
            import copy
            p=copy.deepcopy(panel)
            for e in p['embeds']:
                if e.get('thumbnail',{}).get('url')=='{avatar}':e['thumbnail']['url']='https://example.com/avatar.png'
            validate_panel(p)
        self.assertEqual(len(ROLE_SPECS),5)
        names=[f['name'] for f in COMMUNITY['rules']['embeds'][-1]['fields']]
        self.assertEqual(len(names),6)
        self.assertIn('Bezahlung',names[4])
        self.assertIn('Übergabe',names[5])
