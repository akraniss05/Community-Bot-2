import unittest,sys
from pathlib import Path
from datetime import timedelta
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_store_marketing import coupon_eligible,valid_code,record_key,COUPON,now
class MarketingTests(unittest.TestCase):
    def test_coupon_binding(self):
        d={'type':COUPON,'user_id':'42','state':'reserved','ticket_id':9,'expires_at':(now()+timedelta(days=1)).isoformat()}
        self.assertTrue(coupon_eligible(d,42,9))
        self.assertFalse(coupon_eligible(d,43,9))
        self.assertFalse(coupon_eligible(d,42,10))
        self.assertFalse(coupon_eligible({**d,'expires_at':(now()-timedelta(days=1)).isoformat()},42,9))
    def test_codes(self):
        self.assertEqual(valid_code('nova-r-12345678'),'NOVA-R-12345678')
        self.assertNotEqual(record_key(COUPON,'ABC'),record_key(COUPON,'DEF'))
        with self.assertRaises(ValueError):valid_code('x&y=12345678')
