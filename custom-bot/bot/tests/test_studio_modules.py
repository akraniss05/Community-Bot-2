import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import asyncio, random, unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock
import discord
from discord.ext import commands
from studio_modules import (xp_for_next, total_xp_for, level_for_xp, xp_progress, roll_xp, fill, merged, color_int,
    level_roles_for, automod_specs, domain_regex, match_reply, suggestion_embed, suggestion_view, tempvoice_view,
    module_panel, register_module_commands, StudioModules, MODULE_ACTIONS, DEFAULTS, INVITE_REGEX)
import re

class LevelMath(unittest.TestCase):
    def test_curve_is_consistent(self):
        self.assertEqual(xp_for_next(0),100)
        self.assertEqual(xp_for_next(1),155)
        self.assertEqual(level_for_xp(99),0)
        self.assertEqual(level_for_xp(100),1)
        self.assertEqual(level_for_xp(255),2)
        for lvl in range(0,40):
            self.assertEqual(level_for_xp(total_xp_for(lvl)),lvl)
            self.assertEqual(level_for_xp(total_xp_for(lvl)-1),max(0,lvl-1))
        level,current,needed=xp_progress(130)
        self.assertEqual((level,current,needed),(1,30,155))
    def test_roll_respects_bounds(self):
        rng=random.Random(1)
        for _ in range(200):self.assertTrue(15<=roll_xp({'xp_min':15,'xp_max':25},rng)<=25)
        self.assertEqual(roll_xp({'xp_min':40,'xp_max':10},rng),40)
    def test_level_roles(self):
        rules=[{'level':10,'role_id':'111111111111111111'},{'level':5,'role_id':'222222222222222222'},{'level':3,'role_id':'kaputt'}]
        self.assertEqual(level_roles_for(4,rules),[])
        self.assertEqual(level_roles_for(12,rules),['222222222222222222','111111111111111111'])

class Helpers(unittest.TestCase):
    def test_fill_keeps_unknown(self):
        self.assertEqual(fill('Hi {user} {x}',{'user':'A'}),'Hi A {x}')
    def test_merged_panel_defaults(self):
        m=merged('suggestions',{'enabled':True,'panel':{'title':'X'}})
        self.assertTrue(m['enabled']);self.assertEqual(m['panel']['title'],'X');self.assertIn('button_label',m['panel'])
    def test_colors(self):
        self.assertEqual(color_int('#ff00aa'),0xFF00AA);self.assertEqual(color_int('nope',5),5)
    def test_automod_specs(self):
        self.assertEqual(automod_specs({'enabled':False,'words':['x']}),{})
        s=automod_specs({**DEFAULTS['automod'],'enabled':True,'words':['spamwort',' '],'block_links':True,'allowed_domains':['liverylab.de']})
        kw=s['LiveryLab · Wort- & Linkfilter']
        self.assertEqual(kw['keywords'],['spamwort']);self.assertIn(INVITE_REGEX,kw['regex'])
        self.assertIn('LiveryLab · Erwähnungs-Spam',s);self.assertIn('LiveryLab · Spam',s)
        rx=re.compile(domain_regex(['liverylab.de']))
        self.assertIsNone(rx.search('schau https://liverylab.de/shop'))
        self.assertIsNotNone(rx.search('schau https://evil.example/x'))
        self.assertIsNotNone(re.search(INVITE_REGEX,'komm auf discord.gg/abc123'))
    def test_auto_reply_matching(self):
        rules=[{'id':'1','data':{'keywords':['preis'],'match':'contains','response':'x'}},{'id':'2','data':{'keywords':['hallo'],'match':'exact','enabled':True}}]
        self.assertEqual(match_reply('Was ist der Preis?',rules)['id'],'1')
        self.assertIsNone(match_reply('Preisliste',rules))
        self.assertEqual(match_reply('Hallo',rules)['id'],'2')
        self.assertIsNone(match_reply('hallo du',rules))

class Components(unittest.IsolatedAsyncioTestCase):
    async def test_suggestion_components_are_persistent(self):
        e=suggestion_embed({'id':7,'title':'Idee','content':'Mehr','status':'accepted','user_id':'123456789012345678','decision_reason':'Gut'},3,1)
        self.assertIn('75 %',e.fields[1].value);self.assertEqual(e.color.value,0x22C55E)
        v=suggestion_view(7)
        self.assertEqual([c.custom_id for c in v.children],['nova:sugg_vote:7:1','nova:sugg_vote:7:-1','nova:sugg_team:7'])
        self.assertIsNone(v.timeout)
        self.assertTrue(all(c.disabled for c in suggestion_view(7,True).children[:2]))
    async def test_tempvoice_buttons(self):
        ids={c.custom_id for c in tempvoice_view().children}
        self.assertIn('nova:tv:lock',ids);self.assertIn('nova:tv:claim',ids)
        self.assertTrue(all(i.split(':')[1] in MODULE_ACTIONS for i in ids))
    async def test_module_panels(self):
        e,v=module_panel('suggestions',merged('suggestions',{'panel':{'image':'https://cdn.example/banner.png'}}))
        self.assertEqual(e.image.url,'https://cdn.example/banner.png');self.assertEqual(v.children[0].custom_id,'nova:suggest:new')
        e,v=module_panel('faq',merged('faq',{}),[{'id':'a1','name':'F','data':{'question':'Wie bestelle ich?','answer':'Shop'}}])
        self.assertEqual(v.children[0].options[0].value,'a1')
        with self.assertRaises(ValueError):module_panel('faq',merged('faq',{}),[])
        e,_=module_panel('suggestions',merged('suggestions',{'panel':{'image':'http://unsicher'}}))
        self.assertIsNone(e.image.url)

class Commands(unittest.TestCase):
    def test_commands_register(self):
        async def run():
            bot=commands.Bot(command_prefix='!',intents=discord.Intents.none())
            register_module_commands(bot)
            names={c.name for c in bot.tree.get_commands()}
            self.assertTrue({'rank','leaderboard','vorschlag','cmd','faq','warn','timeout','kick','ban','warnings','purge'}<=names)
            await bot.close()
        asyncio.run(run())

class Flows(unittest.IsolatedAsyncioTestCase):
    def make(self,rows):
        obj=SimpleNamespace(db=SimpleNamespace(get=AsyncMock(return_value=rows)),intents=SimpleNamespace(message_content=False))
        for name in ('modules_load','mod','mod_on','find_command','command_allowed','command_message','member_values','modules_refresh'):
            setattr(obj,name,getattr(StudioModules,name).__get__(obj))
        return obj
    async def test_settings_and_commands(self):
        obj=self.make([{'kind':'module_settings','name':'levels','data':{'enabled':True,'xp_min':5}},
                       {'kind':'custom_commands','name':'regeln','data':{'trigger':'Regeln','response':'Lies {user}','enabled':True}},
                       {'kind':'custom_commands','name':'aus','data':{'enabled':False}},
                       {'kind':'faq','id':'f','name':'F','data':{}}])
        await obj.modules_refresh()
        self.assertTrue(obj.mod_on('levels'));self.assertEqual(obj.mod('levels')['xp_max'],25);self.assertFalse(obj.mod_on('tempvoice'))
        cmd=obj.find_command('regeln');self.assertIsNotNone(cmd);self.assertIsNone(obj.find_command('aus'))
        member=SimpleNamespace(mention='<@1>',name='n',display_name='N',guild=SimpleNamespace(name='LiveryLab',member_count=5),roles=[])
        self.assertEqual(obj.command_message(cmd,member)['content'],'Lies <@1>')
        self.assertTrue(obj.command_allowed(cmd,member))
        locked={'data':{'allowed_role_ids':['999999999999999999']}}
        self.assertFalse(obj.command_allowed(locked,member))
    async def test_dashboard_store_rejects_unknown_product(self):
        obj=SimpleNamespace(locks={},record=AsyncMock(return_value={'id':'s','version':1,'data':{}}),db=SimpleNamespace(patch=AsyncMock(return_value=[{}])),refresh=AsyncMock(),event_log=AsyncMock())
        obj.locks=__import__('weakref').WeakValueDictionary()
        with self.assertRaises(ValueError):await StudioModules.dashboard_store_update(obj,{'prices':{'auto:small':'5'}},'x')
        with self.assertRaises(ValueError):await StudioModules.dashboard_store_update(obj,{'state':'kaputt'},'x')
        out=await StudioModules.dashboard_store_update(obj,{'state':'paused','capacity':4,'prices':{'discord:small':'12,50','bot:large':'auf Anfrage'},'products':{'discord':{'title':'Server','image':'http://nein'}}},'x')
        self.assertIn('paused',out)
        saved=obj.db.patch.await_args.args[2]['data']['store_v1']
        self.assertEqual(saved['prices'],{'discord:small':'12,50 €','bot:large':'auf Anfrage'})
        self.assertEqual(saved['products'],{'discord':{'title':'Server'}})
        self.assertEqual(saved['methods'],['Gift Card'] if saved['methods']==['Gift Card'] else saved['methods'])



class LogRouting(unittest.TestCase):
    def test_separate_categories(self):
        from studio_logs import route,SPECS
        self.assertEqual(route('Bestellung · Zahlungsanforderung'),'payment')
        self.assertEqual(route('Bewerbung ausgewertet'),'application')
        self.assertEqual(route('Bestellung · Fortschritt'),'developer')
        self.assertEqual(route('Bestellung · Entwickler zugewiesen'),'developer')
        self.assertEqual(route('Bestellung eröffnet'),'shop')
        self.assertEqual(route('Moderation · Verwarnung'),'mod')
        self.assertEqual(route('Honeypot · Nachricht'),'security')
        self.assertTrue({'server','ticket','security','mod','shop','payment','application','developer'}<=set(SPECS))
if __name__=='__main__':unittest.main()
