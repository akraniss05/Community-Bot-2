import unittest,sys
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_pricing import make_offer,price_allowed,editable,offer_display
from studio_launch import is_shop_ticket
class PricingTests(unittest.TestCase):
    def test_price(self):
        self.assertEqual(make_offer('25,00','20')['final_cents'],2000)
        self.assertEqual(make_offer('10.01','50')['final_cents'],501)
        self.assertEqual(make_offer('0','100')['final_cents'],0)
        for base,pct in [('-1','0'),('nan','0'),('10','101'),('10','-1'),('1.001','0')]:
            with self.assertRaises(ValueError):make_offer(base,pct)
    def test_roles(self):
        def member(id,admin=False,roles=(),bot=False):
            return SimpleNamespace(id=id,bot=bot,guild_permissions=SimpleNamespace(administrator=admin,manage_guild=True),roles=[SimpleNamespace(id=r) for r in roles])
        self.assertFalse(price_allowed(member(2),1,'99'))
        self.assertTrue(price_allowed(member(1),1,'99'))
        self.assertTrue(price_allowed(member(2,roles=[99]),1,'99'))
        self.assertTrue(price_allowed(member(2,admin=True),1,'99'))
        self.assertFalse(price_allowed(member(1,bot=True),1,'99'))
    def test_custom(self):
        t={'status':'open','metadata':{'shop_order':{'source':'price_panel','product':'custom','package':'Custom-Anfrage'}}}
        self.assertTrue(is_shop_ticket(t));self.assertTrue(editable(t))
        self.assertFalse(editable({**t,'status':'closed'}))
        self.assertEqual(offer_display({'final_cents':2000,'state':'accepted'}),'20,00 € · Vereinbart')

    def test_only_custom_editable(self):
        def ticket(**order):
            return {'status':'open','metadata':{'shop_order':{'source':'price_panel','product':'discord','package':'Klein',**order}}}
        self.assertFalse(editable(ticket(package_key='small',price='10 €')))
        self.assertTrue(editable(ticket(package_key='custom',price='Noch nicht vereinbart')))
        self.assertTrue(editable(ticket(package_key='large',price='auf Anfrage')))
        self.assertFalse(editable(ticket(package_key='custom',giveaway_id='prize')))
