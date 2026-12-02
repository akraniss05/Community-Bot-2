import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_orders import agreed_price, paid_order, order_summary, payment_stamp
from studio_pricing import editable
class OrderTests(unittest.TestCase):
    def test_exact_price(self):
        self.assertEqual(agreed_price({'price':'25 €'}),2500)
        self.assertEqual(agreed_price({'offer':{'state':'accepted','final_cents':1999}}),1999)
        for o in ({'price':'ab 10 €'},{'price':'auf Anfrage'},{'offer':{'state':'pending','final_cents':10}}):
            with self.assertRaises(ValueError):agreed_price(o)
    def test_paid_summary(self):
        t={'id':1,'user_id':'42','status':'closed','metadata':{'shop_order':{'source':'price_panel','product':'discord','package':'Klein','paid_cents':1000,'payment_confirmed_at':'now','payment_confirmed_by':'43','completed_at':'later'}}}
        self.assertTrue(paid_order(t))
        self.assertFalse(editable({**t,'status':'open'}))
        self.assertEqual(order_summary(t)['price'],'10,00 €')
        self.assertEqual(order_summary(t)['customer'],'42')
        t['metadata']['shop_order'].pop('payment_confirmed_at')
        self.assertFalse(paid_order(t))
        with self.assertRaises(ValueError):order_summary(t)
    def test_confirmation_bound_to_actor_and_price(self):
        order={'offer':{'id':'abc'}}
        self.assertNotEqual(payment_stamp(order,100,1),payment_stamp(order,100,2))
        self.assertNotEqual(payment_stamp(order,100,1),payment_stamp(order,101,1))
        self.assertNotEqual(payment_stamp(order,100,1),payment_stamp({'offer':{'id':'def'}},100,1))

    def test_confirmation_bound_to_payment_request(self):
        order={'payment_method':'Gift Card','payment_requested_at':'2026-11-29T10:00:00+00:00'}
        self.assertNotEqual(payment_stamp(order,100,1),payment_stamp({**order,'payment_requested_at':'2026-11-29T11:00:00+00:00'},100,1))
        self.assertNotEqual(payment_stamp(order,100,1),payment_stamp({**order,'payment_method':'Legacy'},100,1))

    def test_fixed_without_acceptance(self):
        self.assertEqual(agreed_price({'package_key':'small','price':'10 €'}),1000)
        self.assertEqual(agreed_price({'package_key':'small','price':'10 €','offer':{'state':'pending','final_cents':500}}),1000)
        with self.assertRaises(ValueError):agreed_price({'package_key':'custom','price':'10 €'})
        self.assertEqual(agreed_price({'package_key':'custom','price':'Noch nicht vereinbart','offer':{'state':'accepted','final_cents':2500}}),2500)

    def test_summary_skips_unchanged_review(self):
        from studio_orders import shop_summary_changed
        import hashlib
        o={'shop_summary_id':'42','shop_summary_review':hashlib.sha256(repr((None,'')).encode()).hexdigest()}
        t={'metadata':{'shop_order':o}}
        self.assertFalse(shop_summary_changed(t))
        t['metadata']['ticket_review']={'stars':5,'consent':True}
        self.assertTrue(shop_summary_changed(t))
