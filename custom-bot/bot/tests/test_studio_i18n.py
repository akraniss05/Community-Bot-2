import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_i18n import ticket_lang,tr
class GermanOnlyTests(unittest.IsolatedAsyncioTestCase):
    async def test_no_language_buttons(self):
        from studio_panel_layout import panel_layout
        from studio_verify import PANEL
        view=panel_layout({**PANEL,'preset_key':'verify'})
        self.assertEqual([x.custom_id for x in view.walk_children() if getattr(x,'custom_id',None)],['nova:verify:1576442818262470857'])
        data={'preset_key':'services','embeds':[{'title':'BESTELLUNG'}],'buttons':[{'label':'Jetzt bestellen','action':'shop','target':'discord'}]}
        view=panel_layout(data)
        self.assertEqual([x.custom_id for x in view.walk_children() if getattr(x,'custom_id',None)],['ll10:shop:discord'])
    async def test_legacy_language_ignored(self):
        from studio_store import order_layout
        t={'id':1,'user_id':'42','status':'open','metadata':{'language':'en','shop_order':{'source':'price_panel','product':'discord','package':'Discord-Server · Klein','price':'10 €'},'ticket_answers':[('Dein Wunsch','Klein und Groß')]}}
        self.assertEqual(ticket_lang(t),'de')
        self.assertEqual(tr('Bestellung','en'),'Bestellung')
        texts=' '.join(getattr(x,'content','') for x in order_layout(t).walk_children() if isinstance(getattr(x,'content',None),str))
        self.assertIn('Discord-Server · Klein',texts)
        self.assertIn('Klein und Groß',texts)
