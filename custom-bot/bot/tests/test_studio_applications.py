import unittest,sys,json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from core import validate_panel
from features import normalize_answer,application_transition
class StudioApplicationTests(unittest.TestCase):
    def test_departments(self):
        presets=json.loads((Path(__file__).resolve().parents[2]/'setup'/'studio-presets.json').read_text())
        panel=next(r for r in presets if r['id'].endswith('000031'))
        validate_panel(panel['data'])
        self.assertEqual([b['label'] for b in panel['data']['buttons']],['Support','Management','Development','Content Creator','Partner'])
        for b in panel['data']['buttons']:
            form=next(r for r in presets if r['id']==b['target'])
            self.assertTrue(form['data']['enabled'])
            self.assertEqual(len(form['data']['questions']),5)
            self.assertEqual(form['data']['accepted_role_id'],'')
            self.assertTrue(all(len(q['label'])<=45 for q in form['data']['questions']))
            for q in form['data']['questions']:self.assertEqual(normalize_answer(q,'Eine ausführliche Testantwort'),'Eine ausführliche Testantwort')
    def test_review(self):
        for decision in ('accepted','rejected','question','interview'):
            self.assertEqual(application_transition('submitted',decision),decision)
        with self.assertRaises(ValueError):application_transition('draft','accepted')
