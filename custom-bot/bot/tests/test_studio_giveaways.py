import unittest,sys
from pathlib import Path
from datetime import timedelta
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_giveaways import choose_winners,gift_package,parse_start,color_value,now,giveaway_card,announcement_card,GIVEAWAY,ANNOUNCEMENT
from studio_pricing import editable
class GiveawayTests(unittest.IsolatedAsyncioTestCase):
    def test_draw(self):
        self.assertEqual(set(choose_winners(['1','1','2'],20)),{'1','2'})
        self.assertEqual(choose_winners([],2),[])
        self.assertEqual(len(choose_winners(['1','2','3'],1)),1)
    def test_prize(self):
        category,package=gift_package('bot:small')
        self.assertTrue(category.endswith('000012'))
        self.assertEqual(package['price'],'0 €')
        self.assertEqual(package['label'],'Discord-Bot · Klein')
        with self.assertRaises(ValueError):gift_package('unknown')
    def test_price_frozen(self):
        self.assertFalse(editable({'status':'open','metadata':{'shop_order':{'source':'price_panel','product':'bot','package':'Klein','giveaway_id':'abc'}}}))
    def test_schedule_color(self):
        self.assertLess(abs((parse_start('jetzt')-now()).total_seconds()),2)
        self.assertEqual(color_value('#4936A8'),0x4936A8)
        with self.assertRaises(ValueError):color_value('bad')
    async def test_native_cards(self):
        d={'type':GIVEAWAY,'state':'active','title':'Test','description':'Test','prize':'bot:small','start_at':now().isoformat(),'end_at':(now()+timedelta(hours=1)).isoformat(),'winner_count':1,'entry_label':'Teilnehmen','entrants':['1'],'color':0x4936A8}
        r={'id':'test','data':d}
        view=giveaway_card(r)
        self.assertLess(view.total_children_count,40)
        self.assertTrue(any(getattr(x,'custom_id',None)=='nova:giveaway_entry:test' for x in view.walk_children()))
        self.assertLess(announcement_card({'id':'test','data':{**d,'type':ANNOUNCEMENT}}).content_length(),4000)
