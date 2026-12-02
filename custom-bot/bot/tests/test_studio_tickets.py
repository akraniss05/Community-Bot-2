import unittest,sys
from pathlib import Path
from datetime import datetime,timezone,timedelta
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_launch import is_shop_ticket,record_id,completed_order
from studio_tickets import support_panel,shop_panel,active_handoff,ticket_controls,review_window_open,order_questions,ticket_embed
class StudioTicketsTests(unittest.IsolatedAsyncioTestCase):
    def test_only_shop_origin(self):
        self.assertFalse(is_shop_ticket({'category_id':record_id(11)}))
        self.assertFalse(is_shop_ticket({'metadata':{'shop_order':{'source':'support','product':'discord','package':'Klein'}}}))
        self.assertTrue(is_shop_ticket({'metadata':{'shop_order':{'source':'price_panel','product':'discord','package':'Klein'}}}))
    def test_support_panel(self):
        d={'selects':[{'options':[{'target':record_id(10)},{'target':record_id(11)},{'target':record_id(15)}]}]}
        self.assertEqual(support_panel(d)['selects'][0]['options'],[{'target':record_id(10)}])
        self.assertEqual([b['target'] for b in shop_panel({})['buttons']],['discord','bot','website','custom'])
    def test_handoff(self):
        now=datetime.now(timezone.utc)
        t={'status':'claimed','assigned_to':'1','metadata':{'handoff':{'from':'1','to':'2','token':'abc','expires_at':(now+timedelta(hours=1)).isoformat()}}}
        self.assertTrue(active_handoff(t,'abc',2,now))
        self.assertFalse(active_handoff(t,'abc',3,now))
        self.assertFalse(active_handoff(t,'wrong',2,now))
        self.assertFalse(active_handoff(t,'abc',2,now+timedelta(hours=2)))
        self.assertFalse(active_handoff({**t,'assigned_to':'3'},'abc',2,now))
        self.assertFalse(active_handoff({**t,'status':'closed'},'abc',2,now))
    def test_review_window(self):
        now=datetime.now(timezone.utc)
        t={'closed_at':now.isoformat(),'metadata':{'shop_order':{'source':'price_panel','product':'website','package':'Custom','completed_at':now.isoformat()}}}
        self.assertTrue(review_window_open(t,now))
        self.assertFalse(review_window_open(t,now+timedelta(hours=25)))
        self.assertFalse(review_window_open({'closed_at':now.isoformat()},now))
        t['metadata']['ticket_review']={'stars':5}
        self.assertFalse(review_window_open(t,now))
    async def test_completion_and_controls(self):
        t={'id':42,'status':'open','metadata':{'shop_order':{'source':'price_panel','product':'discord','package':'Klein'}}}
        self.assertFalse(completed_order(t))
        self.assertFalse(review_window_open(t))
        self.assertIn('Übergabe abgeschlossen',[b.label for b in ticket_controls(42,t,staff_menu=True).children])
        self.assertNotIn('Übergabe abgeschlossen',[b.label for b in ticket_controls(42,{'status':'open'}).children])
        t['metadata']['shop_order']['completed_at']='2026-11-29T10:00:00+00:00'
        self.assertTrue(completed_order(t))
        self.assertTrue(next(b for b in ticket_controls(42,t,staff_menu=True).children if b.label=='Übergabe abgeschlossen').disabled)
        self.assertEqual(order_questions('bot'),order_questions('discord'))
        self.assertEqual(order_questions('discord'),[])
        self.assertEqual(order_questions('website'),[])
    def test_ticket_embed_status(self):
        t={'id':42,'status':'claimed','assigned_to':'123','metadata':{'ticket_answers':[['Was möchtest du haben?','RP mit Fraktionen']]}}
        embed=ticket_embed(t,{'name':'Support'})
        self.assertIn('In Bearbeitung',embed.fields[0].value)
        self.assertEqual(embed.fields[1].value,'<@123>')
        self.assertEqual(embed.fields[-1].value,'RP mit Fraktionen')

    async def test_shop_customer_buttons(self):
        t={'id':42,'status':'open','metadata':{'shop_order':{'source':'price_panel','product':'discord','package':'Klein'}}}
        self.assertEqual([b.label for b in ticket_controls(42,t).children],['Auftrag übernehmen'])

    async def test_assigned_order_lifecycle_buttons(self):
        from studio_store import customer_buttons,order_layout
        t={'id':42,'user_id':'1','status':'open','metadata':{'shop_order':{'source':'price_panel','product':'discord','package':'Klein','key':'small','package_key':'small','price':'10 €','developer_id':'2'}}}
        buttons={b.custom_id.rsplit(':',1)[-1]:b for b in customer_buttons(t)}
        self.assertEqual(set(buttons),{'ready','request','money','deliver','close'})
        self.assertFalse(buttons['ready'].disabled)
        self.assertTrue(buttons['request'].disabled)
        t['metadata']['shop_order']['ready_at']='2026-12-02T10:00:00+00:00'
        buttons={b.custom_id.rsplit(':',1)[-1]:b for b in customer_buttons(t)}
        self.assertFalse(buttons['request'].disabled)
        self.assertTrue(buttons['money'].disabled)
        self.assertLessEqual(order_layout(t).total_children_count,40)

    async def test_intermediate_order_dm_suppressed(self):
        from studio_store import StudioStore
        from types import SimpleNamespace
        from unittest.mock import AsyncMock
        obj=SimpleNamespace(fetch_user=AsyncMock(),db=SimpleNamespace(get=AsyncMock()))
        t={'id':42,'user_id':'1','metadata':{'shop_order':{'source':'price_panel','product':'discord','package':'Klein'}}}
        await StudioStore.order_notify(obj,t,'Zwischenstand')
        await StudioStore.order_notify(obj,t,'Nicht abgeschlossen',final=True)
        obj.fetch_user.assert_not_called()
        obj.db.get.assert_not_called()

    async def test_v94_layout(self):
        from studio_store import order_layout
        t={'id':42,'user_id':'1','status':'open','metadata':{'shop_order':{'source':'price_panel','product':'discord','package':'Klein'}}}
        v=order_layout(t)
        self.assertLessEqual(v.total_children_count,40)
        self.assertLessEqual(v.content_length(),4000)
        self.assertEqual(len(v.children),1)
        self.assertTrue(any(getattr(x,'custom_id',None)=='ll10:order_work:42:open' for x in v.walk_children()))

    async def test_v94_dm_and_closed_controls(self):
        from studio_store import order_dm_layout,customer_buttons
        t={'id':42,'user_id':'1','channel_id':'2','status':'closed','metadata':{'shop_order':{'source':'price_panel','product':'discord','package':'Klein'}}}
        v=order_dm_layout(t,'Bestellupdate','example')
        self.assertLessEqual(v.total_children_count,40)
        self.assertLessEqual(v.content_length(),4000)
        self.assertEqual(len(v.children),1)
        self.assertEqual(customer_buttons(t),[])
        self.assertNotIn('Zahlungsdetails',[b.label for b in customer_buttons(t)])
        self.assertTrue(any(getattr(x,'url',None) for x in v.walk_children()))
        self.assertFalse(any(getattr(x,'custom_id',None) for x in v.walk_children()))


class TicketChannelNamingTests(unittest.TestCase):
    def test_separate_ticket_prefixes(self):
        from studio_store import ticket_name_prefix,typed_ticket_name,is_ticket_channel_name,TICKET_NAME_PREFIXES
        from studio_launch import record_id
        for n,expected in [(10,'support-allgemein-1'),(11,'bestellung-discord-server-1'),(12,'bestellung-discord-bot-1'),(13,'bestellung-website-1'),(71,'kunden-support-1')]:
            name=typed_ticket_name(ticket_name_prefix(record_id(n)),1)
            self.assertEqual(name,expected)
            self.assertTrue(is_ticket_channel_name(name))
        self.assertEqual(len(set(TICKET_NAME_PREFIXES.values())),10)
        self.assertFalse(is_ticket_channel_name('kunden-support'))


class CustomerSupportTests(unittest.IsolatedAsyncioTestCase):
    def test_customer_number(self):
        from studio_store import parse_support_customer_number
        for value in ('1495533972585709659',' 1495533972585709659 ','LL-00025'):
            self.assertEqual(parse_support_customer_number(value),value.strip())
        for value in ('','0','NOVA-0025','25','25&user_id=neq.1'):
            with self.assertRaises(ValueError):parse_support_customer_number(value)

    async def test_customer_ownership_and_issue(self):
        from studio_store import StudioStore
        from studio_launch import GUILD
        from types import SimpleNamespace as S
        from unittest.mock import AsyncMock
        uid='1495533972585709659'
        row={'id':25,'user_id':uid,'status':'archived','channel_id':'456','metadata':{'shop_order':{'source':'price_panel','product':'bot','package':'Bot Klein','completed_at':'2026-12-02T10:00:00Z'}}}
        obj=S(guild_id=GUILD,store_orders=AsyncMock(return_value=[row,{**row,'id':26}]))
        i=S(guild_id=GUILD,user=S(id=int(uid),bot=False))
        orders,issue=await StudioStore.validate_customer_support(obj,i,uid,'Mein Bot startet nicht.')
        self.assertEqual([o['id'] for o in orders],[25,26])
        self.assertEqual(issue,'Mein Bot startet nicht.')
        obj.store_orders.assert_awaited_once_with(uid=int(uid))
        with self.assertRaises(ValueError):await StudioStore.validate_customer_support(obj,i,uid,'   ')
        obj.store_orders.return_value=[{**row,'user_id':'999999999999999999'}]
        with self.assertRaises(ValueError):await StudioStore.validate_customer_support(obj,i,uid,'Mein Bot startet nicht.')
        obj.store_orders.return_value=[]
        with self.assertRaises(ValueError):await StudioStore.validate_customer_support(obj,i,uid,'Mein Bot startet nicht.')
