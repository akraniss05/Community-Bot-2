import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_launch import rating_target,rating_id,RETIRE,public_review_text
class StudioLaunchTests(unittest.TestCase):
    def test_rating(self):
        self.assertEqual(rating_target('42:5'),(42,5))
        for bad in ['0:5','42:0','42:6','42:12','x:5']:
            with self.assertRaises(ValueError):rating_target(bad)
    def test_id(self):
        self.assertEqual(rating_id(1,2),rating_id(1,2))
        self.assertNotEqual(rating_id(1,2),rating_id(1,3))
    def test_cleanup_exact(self):
        self.assertEqual(len(RETIRE),9)
        self.assertEqual(len(set(RETIRE.values())),9)
    def test_public_feedback(self):
        self.assertEqual(public_review_text({'feedback':'Privat','consent':True}), '')
        self.assertEqual(public_review_text({'feedback':'Privat','public_feedback':True,'consent':False}), '')
        self.assertEqual(public_review_text({'feedback':'  Gute Arbeit!  ','public_feedback':True,'consent':True}), 'Gute Arbeit!')
