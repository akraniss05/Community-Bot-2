import unittest,sys
from types import SimpleNamespace
from unittest.mock import AsyncMock
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_shop import get_package,application_option,PRODUCTS,PRODUCT_CATEGORIES,EXTRA_RETIRE,StudioShop,SHOP_CHANNEL,package_panel
from studio_launch import GUILD
from core import validate_panel
class StudioShopTests(unittest.TestCase):
    def test_packages(self):
        self.assertEqual(get_package('discord:small')[1]['price'],'10 €')
        self.assertEqual(get_package('discord:large')[1]['price'],'25 €')
        self.assertEqual(get_package('bot:small')[1]['price'],'ab 10 €')
        self.assertEqual(get_package('bot:large')[1]['price'],'auf Anfrage')
        self.assertEqual(get_package('website:small')[1]['price'],'ab 25 €')
        self.assertEqual(get_package('website:large')[1]['price'],'auf Anfrage')
        for bad in ('custom:small','unknown:small','discord','discord:small:large'):
            with self.assertRaises(ValueError):get_package(bad)
    def test_actions(self):
        self.assertEqual(len(PRODUCT_CATEGORIES),3)
        self.assertEqual(get_package('custom:custom')[1]['price'],'Noch nicht vereinbart')
        for key in PRODUCTS:self.assertEqual(get_package(key+':custom')[1]['key'],'custom')
        validate_panel({'buttons':[{'label':k,'action':'shop','target':k} for k in PRODUCTS]})
    def test_application(self):
        self.assertEqual(application_option('Development')['emoji'],'💻')
        self.assertEqual(application_option('Andere'),{})
    def test_retire(self):
        self.assertEqual(set(EXTRA_RETIRE),{32,38,52})

class ShopFlowTests(unittest.IsolatedAsyncioTestCase):
    async def test_all_products_have_dropdown_and_order_button(self):
        for key in PRODUCTS:
            embed,view=package_panel(key)
            self.assertEqual([o.value for o in view.children[0].options],['small','large'])
            self.assertTrue(view.children[1].disabled)
            for size in ('small','large'):
                embed,view=package_panel(key,size)
                self.assertFalse(view.children[1].disabled)
                self.assertEqual(view.children[1].custom_id,f'nova:shop_order:{key}:{size}')
                self.assertEqual([o.value for o in view.children[0].options if o.default],[size])
    async def test_selection_edits_same_panel(self):
        obj=SimpleNamespace(guild_id=GUILD,user_language=AsyncMock(return_value='de'))
        i=SimpleNamespace(guild_id=GUILD,channel_id=SHOP_CHANNEL,user=SimpleNamespace(id=42),data={'values':['large']},response=SimpleNamespace(edit_message=AsyncMock()))
        await StudioShop.shop_pick(obj,i,'website')
        view=i.response.edit_message.call_args.kwargs['view']
        self.assertEqual(view.children[1].custom_id,'nova:shop_order:website:large')
    async def test_order_modal_then_ticket(self):
        for target in ('discord:small','discord:large','bot:small','bot:large','website:small','website:large','custom:custom','discord:custom','bot:custom','website:custom'):
            obj=SimpleNamespace(guild_id=GUILD,record=AsyncMock(return_value={'data':{'enabled':True}}),open_ticket=AsyncMock(),user_language=AsyncMock(return_value='de'))
            i=SimpleNamespace(guild_id=GUILD,channel_id=SHOP_CHANNEL,user=SimpleNamespace(id=42),response=SimpleNamespace(send_modal=AsyncMock()))
            await StudioShop.shop_order(obj,i,target)
            obj.open_ticket.assert_not_called()
            modal=i.response.send_modal.call_args.args[0]
            self.assertEqual(len(modal.children),1)
            modal.children[0]._value='RP mit Fraktionen'
            submit=SimpleNamespace(guild_id=GUILD,channel_id=SHOP_CHANNEL,user=i.user,response=SimpleNamespace(defer=AsyncMock()),followup=SimpleNamespace(send=AsyncMock()))
            await modal.on_submit(submit)
            product,package=get_package(target)
            obj.open_ticket.assert_awaited_once_with(submit,product['category'],[('Dein Wunsch','RP mit Fraktionen')],package=package)
    async def test_order_outside_shop_rejected(self):
        obj=SimpleNamespace(guild_id=GUILD,open_ticket=AsyncMock())
        i=SimpleNamespace(guild_id=GUILD,channel_id=123)
        with self.assertRaises(ValueError):await StudioShop.shop_order(obj,i,'discord:small')
        obj.open_ticket.assert_not_called()
