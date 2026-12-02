import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from db import api_headers

class ApiHeadersTests(unittest.TestCase):
    def test_secret_key_only_apikey(self):
        self.assertEqual(api_headers(' sb_secret_example '),{'apikey':'sb_secret_example'})
    def test_legacy_jwt(self):
        key='eyJexample.payload.signature'
        self.assertEqual(api_headers(key),{'apikey':key,'Authorization':'Bearer '+key})
    def test_reject_publishable_and_empty(self):
        for key in ('sb_publishable_example','','SUPABASE_SERVICE_ROLE_KEY'):
            with self.assertRaises(ValueError):api_headers(key)
