import sys,unittest,weakref
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock,MagicMock
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_store_center import StudioStoreCenter,customer_label,deletable,deleted,OWNER_ONLY_ACTIONS,DASHBOARD_ROLE_NAME
from studio_orders import StudioOrders
from studio_store import overview_text,StudioStore

def order(**o):
    base={'source':'price_panel','product':'discord','package':'Discord-Server · Klein','price':'10 €'}
    return {'id':7,'user_id':'123456789012345678','status':'open','channel_id':'223456789012345678','metadata':{'shop_order':{**base,**o}}}

class Helpers(unittest.TestCase):
    def test_customer_label(self):
        self.assertEqual(customer_label({'customer_number':'LL-00042'},'1'),'LL-00042')
        self.assertEqual(customer_label({'customer_number':'kaputt'},'99'),'99')
        self.assertEqual(customer_label({},None),'—')
    def test_deletable_only_finished_or_cancelled(self):
        self.assertFalse(deletable(order()))
        self.assertFalse(deletable(order(payment_confirmed_at='x')))
        self.assertTrue(deletable(order(completed_at='x')))
        self.assertTrue(deletable({**order(),'status':'archived'}))
        self.assertFalse(deletable(order(completed_at='x',dashboard_deleted_at='y')))
        self.assertFalse(deletable({'status':'closed','metadata':{}}))
        self.assertTrue(deleted(order(dashboard_deleted_at='y')))
    def test_order_card_shows_customer_number(self):
        self.assertIn('LL-00003',overview_text(order(customer_number='LL-00003'),'BESTELLUNG'))
        self.assertIn('123456789012345678',overview_text(order(),'BESTELLUNG'))
    def test_owner_only(self):
        self.assertIn('order_delete',OWNER_ONLY_ACTIONS)
        self.assertIn('Dashboard',DASHBOARD_ROLE_NAME)

class Flows(unittest.IsolatedAsyncioTestCase):
    def bot(self,rows):
        db=SimpleNamespace(get=AsyncMock(side_effect=lambda table,q='':rows.get(table,[])),patch=AsyncMock(return_value=[{}]),rpc=AsyncMock(return_value='LL-00001'),insert=AsyncMock(),request=AsyncMock())
        return SimpleNamespace(db=db,locks=weakref.WeakValueDictionary(),event_log=AsyncMock(),guild_id=1,fetch_channel=AsyncMock())
    async def test_customer_role_only_after_completed_purchase(self):
        b=SimpleNamespace(guild=MagicMock(),db=SimpleNamespace(patch=AsyncMock()),event_log=AsyncMock())
        paid=order(payment_confirmed_at='2026-12-01T10:00:00+00:00',paid_cents=1000,customer_role_state='pending')
        await StudioOrders.grant_customer_role(b,paid)
        b.guild.assert_not_called()  # bezahlt, aber noch nicht abgeschlossen → keine Rolle
        await StudioOrders.grant_customer_role(b,order(completed_at='x',customer_role_state='pending'))
        b.guild.assert_not_called()  # abgeschlossen ohne bestätigte Zahlung → keine Rolle
    async def test_delete_rejects_active_and_accepts_finished(self):
        b=self.bot({'tickets':[order()]})
        with self.assertRaises(ValueError):await StudioStoreCenter.store_order_delete(b,{'ticket_id':7},'owner')
        done={**order(completed_at='2026-12-01T10:00:00+00:00'),'status':'closed'}
        b=self.bot({'tickets':[done],'transcripts':[]})
        out=await StudioStoreCenter.store_order_delete(b,{'ticket_id':7},'owner')
        self.assertIn('gelöscht',out)
        patched=b.db.patch.await_args.args[2]['metadata']['shop_order']
        self.assertTrue(patched['dashboard_deleted_at']);self.assertEqual(patched['dashboard_deleted_by'],'owner')
        b.fetch_channel.assert_not_awaited()  # ohne Transkript bleibt der Kanal bestehen
    async def test_customer_number_never_blocks_order(self):
        b=self.bot({});b.db.rpc=AsyncMock(side_effect=RuntimeError('Migration fehlt'))
        self.assertIsNone(await StudioStoreCenter.store_customer_number(b,'123456789012345678'))
        b.db.rpc=AsyncMock(return_value='LL-00009')
        self.assertEqual(await StudioStoreCenter.store_customer_number(b,'123456789012345678'),'LL-00009')
        b.db.rpc=AsyncMock(return_value='; drop')
        self.assertIsNone(await StudioStoreCenter.store_customer_number(b,'123456789012345678'))
    async def test_store_orders_hide_deleted(self):
        rows=[order(),order(dashboard_deleted_at='x',completed_at='y')]
        b=SimpleNamespace(fetch_all=AsyncMock(return_value=rows))
        self.assertEqual(len(await StudioStore.store_orders(b)),1)
    async def test_dashboard_sync_adds_and_removes(self):
        b=self.bot({'dashboard_members':[{'discord_id':'111111111111111111'},{'discord_id':'222222222222222222'}]})
        await StudioStoreCenter.dashboard_apply(b,{'222222222222222222','333333333333333333'},full=True)
        self.assertEqual(b.db.insert.await_args.args[1]['discord_id'],'333333333333333333')
        self.assertIn('111111111111111111',b.db.request.await_args.args[1])
        b=self.bot({'dashboard_members':[{'discord_id':'111111111111111111'},{'discord_id':'222222222222222222'}]})
        await StudioStoreCenter.dashboard_apply(b,set(),check={'222222222222222222'})
        self.assertEqual(b.db.request.await_count,1);self.assertIn('222222222222222222',b.db.request.await_args.args[1])

class WorkerGate(unittest.IsolatedAsyncioTestCase):
    async def test_admin_cannot_delete_orders(self):
        import main
        actions=[{'id':'a','actor':'u','action':'order_delete','payload':{'ticket_id':1}}]
        patches=[]
        db=SimpleNamespace(rpc=AsyncMock(side_effect=lambda name,data=None:actions if name=='claim_actions' else 'admin'),patch=AsyncMock(side_effect=lambda *a:patches.append(a)),insert=AsyncMock())
        b=SimpleNamespace(is_ready=lambda:True,refresh=AsyncMock(),db=db,execute=AsyncMock(return_value='ok'),latency=0.1,guild_id=1,config={},guild=MagicMock(side_effect=RuntimeError('stop')))
        await main.NovaBot.worker.coro(b)
        b.execute.assert_not_awaited()
        self.assertEqual(patches[0][2]['status'],'failed');self.assertIn('Owner',patches[0][2]['result'])

if __name__=='__main__':unittest.main()

class OwnerRole(unittest.IsolatedAsyncioTestCase):
    def bot(self):
        g=SimpleNamespace(owner_id=1,get_role=lambda rid:SimpleNamespace(id=rid),fetch_member=AsyncMock())
        b=SimpleNamespace(guild=lambda:g,owner_id=2,user=SimpleNamespace(id=3),_access_role_ids={'owner':50,'dashboard':60},event_log=AsyncMock())
        b.access_level_for=lambda m:StudioStoreCenter.access_level_for(b,m)
        return b,g
    async def test_owner_member(self):
        b,_=self.bot()
        mk=lambda uid,*roles:SimpleNamespace(id=uid,bot=False,roles=[SimpleNamespace(id=r) for r in roles])
        self.assertTrue(await StudioStoreCenter.is_owner_member(b,mk(1)))
        self.assertTrue(await StudioStoreCenter.is_owner_member(b,mk(2)))
        self.assertTrue(await StudioStoreCenter.is_owner_member(b,mk(9,50)))
        self.assertFalse(await StudioStoreCenter.is_owner_member(b,mk(9,60)))
        self.assertFalse(await StudioStoreCenter.is_owner_member(b,SimpleNamespace(id=9,bot=True,roles=[SimpleNamespace(id=50)])))
        self.assertEqual(StudioStoreCenter.access_level_for(b,mk(9,60,50)),'owner')
        self.assertEqual(StudioStoreCenter.access_level_for(b,mk(9,60)),'admin')
        self.assertIsNone(StudioStoreCenter.access_level_for(b,mk(9)))
    async def test_guard_removes_role_given_by_non_owner(self):
        b,g=self.bot();member=SimpleNamespace(roles=[SimpleNamespace(id=50)],remove_roles=AsyncMock())
        g.get_role=lambda rid:member.roles[0];g.fetch_member=AsyncMock(return_value=member)
        entry=SimpleNamespace(user_id=77,target=SimpleNamespace(id=9),after=SimpleNamespace(roles=[SimpleNamespace(id=50)]))
        await StudioStoreCenter.owner_role_guard(b,entry)
        member.remove_roles.assert_awaited_once();b.event_log.assert_awaited_once()
        member.remove_roles.reset_mock();entry.user_id=1
        await StudioStoreCenter.owner_role_guard(b,entry)
        member.remove_roles.assert_not_awaited()
    async def test_levels_written(self):
        db=SimpleNamespace(get=AsyncMock(return_value=[{'discord_id':'111111111111111111','level':'admin'}]),insert=AsyncMock(),request=AsyncMock())
        b=SimpleNamespace(db=db)
        await StudioStoreCenter.dashboard_apply(b,{'111111111111111111':'owner'},full=True)
        self.assertEqual(db.insert.await_args.args[1]['level'],'owner');db.request.assert_not_awaited()

class PanelMove(unittest.IsolatedAsyncioTestCase):
    async def test_publish_to_new_channel_removes_old_message(self):
        import main
        data={'channel_id':'200000000000000000','previous_message':{'channel_id':'100000000000000000','message_id':'300000000000000000'},'embeds':[{'title':'Support'}],'buttons':[],'selects':[]}
        old_msg=SimpleNamespace(author=SimpleNamespace(id=3),delete=AsyncMock())
        new_ch=SimpleNamespace(send=AsyncMock(return_value=SimpleNamespace(id=400000000000000000)))
        old_ch=SimpleNamespace(fetch_message=AsyncMock(return_value=old_msg))
        db=SimpleNamespace(patch=AsyncMock(return_value=[{}]))
        b=SimpleNamespace(record=AsyncMock(return_value={'id':'r','kind':'panels','version':1,'data':data}),channel=AsyncMock(side_effect=lambda cid:new_ch if cid=='200000000000000000' else old_ch),message=lambda d,m=None:{'content':'','embeds':[],'view':None},user=SimpleNamespace(id=3),db=db)
        out=await main.NovaBot.execute(b,{'action':'publish_panel','payload':{'record_id':'r'},'actor':'u'})
        self.assertIn('400000000000000000',out)
        old_msg.delete.assert_awaited_once()
        saved=db.patch.await_args.args[2]['data']
        self.assertEqual(saved['message_id'],'400000000000000000');self.assertNotIn('previous_message',saved)
    async def test_foreign_old_message_is_kept(self):
        import main
        data={'channel_id':'200000000000000000','previous_message':{'channel_id':'100000000000000000','message_id':'300000000000000000'},'embeds':[{'title':'x'}],'buttons':[],'selects':[]}
        old_msg=SimpleNamespace(author=SimpleNamespace(id=99),delete=AsyncMock())
        b=SimpleNamespace(record=AsyncMock(return_value={'id':'r','kind':'panels','version':1,'data':data}),channel=AsyncMock(side_effect=lambda cid:SimpleNamespace(send=AsyncMock(return_value=SimpleNamespace(id=5)),fetch_message=AsyncMock(return_value=old_msg))),message=lambda d,m=None:{},user=SimpleNamespace(id=3),db=SimpleNamespace(patch=AsyncMock(return_value=[{}])))
        await main.NovaBot.execute(b,{'action':'publish_panel','payload':{'record_id':'r'},'actor':'u'})
        old_msg.delete.assert_not_awaited()

class RoleNames(unittest.IsolatedAsyncioTestCase):
    async def test_names_and_legacy_rename(self):
        from studio_store_center import OWNER_ROLE_NAME,DASHBOARD_ROLE_NAME
        self.assertEqual((OWNER_ROLE_NAME,DASHBOARD_ROLE_NAME),('Dashboard *','Dashboard'))
        top=SimpleNamespace(position=10)
        class R(SimpleNamespace):
            def __lt__(s,o):return True
        legacy=R(id=5,name='👑 LiveryLab Owner',managed=False,permissions=SimpleNamespace(value=8),edit=AsyncMock())
        g=SimpleNamespace(fetch_roles=AsyncMock(return_value=[legacy]),me=SimpleNamespace(top_role=top,guild_permissions=SimpleNamespace(manage_roles=True,administrator=True)))
        db=SimpleNamespace(patch=AsyncMock(return_value=[{}]))
        b=SimpleNamespace(guild=lambda:g,record=AsyncMock(return_value={'version':1,'data':{}}),db=db)
        role=await StudioStoreCenter.access_role(b,'owner')
        self.assertIs(role,legacy);legacy.edit.assert_awaited_once();self.assertEqual(legacy.edit.await_args.kwargs['name'],'Dashboard *')
        self.assertEqual(db.patch.await_args.args[2]['data']['owner_role_id'],'5')
