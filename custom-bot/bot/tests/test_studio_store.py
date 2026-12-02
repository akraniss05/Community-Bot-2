import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_store import order_number,progress,stage,bar,store_config,order_card,gift_card_method
from studio_pricing import editable
class StoreTests(unittest.TestCase):
    def ticket(self,**kw):
        return {'id':12,'status':'open','metadata':{'shop_order':{'source':'price_panel','product':'bot','package':'Discord-Bot · Klein','price':'ab 10 €',**kw}}}
    def test_lifecycle(self):
        t=self.ticket();self.assertEqual(order_number(t),'NOVA-0012');self.assertEqual(stage(t),'Neue Anfrage')
        t=self.ticket(offer={'state':'accepted','final_cents':1000},progress=75,started_at='now')
        self.assertEqual(progress(t),75);self.assertEqual(stage(t),'In Entwicklung');self.assertFalse(editable(t))
        self.assertEqual(len(bar(75)),8)
        t=self.ticket(progress=100,payment_requested_at='now')
        self.assertEqual(stage(t),'Zahlung ausstehend')
        self.assertEqual(order_card(t).title,'📦 LiveryLab Studios – Bestellung')
    def test_gift_card_only(self):
        self.assertEqual(store_config({'store_v1':{'methods':['PayPal','Stripe']}})['methods'],['Gift Card'])
        self.assertEqual(gift_card_method('giftcard'),'Gift Card')
        self.assertEqual(gift_card_method(),'Gift Card')
        with self.assertRaises(ValueError):gift_card_method('PayPal')

    def test_store_defaults(self):
        self.assertEqual(store_config({})['state'],'open')
        self.assertEqual(store_config({'store_v1':{'state':'paused'}})['state'],'paused')

    def test_weekly_number(self):
        from studio_store import week_key,next_weekly_number,shop_channel_name
        from datetime import datetime,timezone
        self.assertEqual(week_key(datetime(2026,11,29,23,0,tzinfo=timezone.utc)),'2026-W49')
        self.assertEqual(next_weekly_number({'week':'2026-W48','number':99},'2026-W49'),1)
        self.assertEqual(next_weekly_number({'week':'2026-W49','number':1},'2026-W49'),2)
        self.assertEqual(shop_channel_name(1),'shop-bestellung-001')

    def test_developer_queues(self):
        from studio_store import queue_positions
        a=self.ticket(developer_id='1',developer_assigned_at='2026-11-29T10:00:00+00:00')
        b={**self.ticket(developer_id='1',developer_assigned_at='2026-11-29T11:00:00+00:00'),'id':13}
        c={**self.ticket(developer_id='2'),'id':14}
        self.assertEqual(queue_positions([b,c,a]),{12:1,13:2,14:1})
        self.assertEqual(queue_positions([{**a,'status':'closed'},b,c]),{13:1,14:1})

    def test_personal_queues(self):
        from studio_store import queue_positions
        a=self.ticket(developer_id='1',developer_assigned_at='2026-11-29T10:00:00+00:00')
        b={**self.ticket(developer_id='1',developer_assigned_at='2026-11-29T11:00:00+00:00'),'id':13}
        c={**self.ticket(developer_id='2',developer_assigned_at='2026-11-29T12:00:00+00:00'),'id':14}
        self.assertEqual(queue_positions([c,b,a]),{12:1,13:2,14:1})
        self.assertEqual(queue_positions([{**a,'status':'closed'},b,c]),{13:1,14:1})
