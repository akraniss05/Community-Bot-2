import unittest, sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from main import NovaBot
class FormDatabase:
 def __init__(self): self.session=None
 async def get(self,*args): return [self.session] if self.session else []
 async def insert(self,table,value,**kw):self.session={**value,'id':'session','page':0,'answers':{},'status':'draft'};return [self.session]
 async def patch(self,table,query,value):self.session.update(value);return [self.session]
class Workflows(unittest.IsolatedAsyncioTestCase):
 async def test_twelve_questions_resume_across_three_modals(self):
  db=FormDatabase();form={'id':'form','name':'Bewerbung','data':{'questions':[{'label':f'Frage {i}','type':'long'} for i in range(12)]}}
  obj=SimpleNamespace(db=db,record=AsyncMock(return_value=form),user_language=AsyncMock(return_value='de'))
  for n,expected in enumerate([5,5,2]):
   response=SimpleNamespace(send_modal=AsyncMock())
   interaction=SimpleNamespace(user=SimpleNamespace(id=123),response=response)
   await NovaBot.application(obj,interaction,'form')
   modal=response.send_modal.call_args.args[0]
   self.assertEqual(len(modal.children),expected)
   for item in modal.children:item._value='Antwort'
   submit=SimpleNamespace(user=SimpleNamespace(id=123),response=SimpleNamespace(defer=AsyncMock()),followup=SimpleNamespace(send=AsyncMock()))
   await modal.on_submit(submit)
   self.assertEqual(db.session['page'],n+1)
  self.assertEqual(db.session['status'],'submitted');self.assertEqual(len(db.session['answers']),12)
 async def test_mixed_questions_real_select_and_cursor(self):
  db=FormDatabase();form={'id':'form','name':'Bewerbung','data':{'questions':[{'label':'Name','type':'short'},{'label':'Erfahrung?','type':'boolean'},{'label':'Rollen','type':'multi','options':['A','B']}]}}
  obj=SimpleNamespace(db=db,record=AsyncMock(return_value=form),user_language=AsyncMock(return_value='de'))
  i=SimpleNamespace(user=SimpleNamespace(id=123),response=SimpleNamespace(send_modal=AsyncMock()))
  await NovaBot.application(obj,i,'form')
  modal=i.response.send_modal.call_args.args[0];self.assertEqual(len(modal.children),1);modal.children[0]._value='Name'
  submit=SimpleNamespace(user=SimpleNamespace(id=123),response=SimpleNamespace(defer=AsyncMock()),followup=SimpleNamespace(send=AsyncMock()))
  await modal.on_submit(submit);self.assertEqual(db.session['cursor'],1)
  i=SimpleNamespace(user=SimpleNamespace(id=123),response=SimpleNamespace(send_message=AsyncMock()))
  await NovaBot.application(obj,i,'form')
  view=i.response.send_message.call_args.kwargs['view'];self.assertEqual(len(view.children[0].options),2)
  i=SimpleNamespace(user=SimpleNamespace(id=123),data={'values':['0']},response=SimpleNamespace(defer=AsyncMock()),followup=SimpleNamespace(send=AsyncMock()))
  await NovaBot.application_pick(obj,i,'form:1');self.assertEqual(db.session['answers']['1'],'Ja')
  i.data={'values':['0','1']}
  await NovaBot.application_pick(obj,i,'form:2');self.assertEqual(db.session['answers']['2'],'A, B');self.assertEqual(db.session['status'],'submitted')
 async def test_closed_application_rejected(self):
  obj=SimpleNamespace(record=AsyncMock(return_value={'data':{'enabled':False}}))
  with self.assertRaises(ValueError):await NovaBot.application(obj,None,'form')
 async def test_foreign_channel_rejected(self):
  obj=SimpleNamespace(guild_id=123,fetch_channel=AsyncMock(return_value=SimpleNamespace(guild=SimpleNamespace(id=999))))
  with self.assertRaises(ValueError):await NovaBot.channel(obj,'123456789012345678')
 async def test_restart_does_not_require_view_registration(self):
  # Global component routing is reconstructed by code, not an in-memory View registry.
  obj=SimpleNamespace(guild_id=123,ticket_action=AsyncMock(return_value='Aktualisiert'))
  import discord
  i=SimpleNamespace(type=discord.InteractionType.component,guild_id=123,user=SimpleNamespace(id=42),data={'custom_id':'nova:ticket_close:17'},response=SimpleNamespace(defer=AsyncMock(),is_done=lambda:True),followup=SimpleNamespace(send=AsyncMock()))
  await NovaBot.on_interaction(obj,i)
  obj.ticket_action.assert_awaited_once_with(17,'close',i.user)
 async def test_application_reply_is_private_and_returns_to_review(self):
  session={'id':'session','page':4,'status':'question','answers':{'0':'Name','_pending_question':'Noch Erfahrung?'}}
  db=SimpleNamespace(get=AsyncMock(return_value=[session]),patch=AsyncMock(return_value=[session]))
  obj=SimpleNamespace(db=db,user_language=AsyncMock(return_value='de'))
  i=SimpleNamespace(user=SimpleNamespace(id=123),response=SimpleNamespace(send_modal=AsyncMock()))
  await NovaBot.application_reply(obj,i,'session')
  self.assertIn('user_id=eq.123',db.get.call_args.args[1])
  modal=i.response.send_modal.call_args.args[0]
  modal.children[0]._value='Ja, ein Jahr.'
  submit=SimpleNamespace(user=i.user,response=SimpleNamespace(defer=AsyncMock()),followup=SimpleNamespace(send=AsyncMock()))
  await modal.on_submit(submit)
  query,payload=db.patch.call_args.args[1:]
  self.assertIn('user_id=eq.123',query);self.assertIn('page=eq.4',query)
  self.assertEqual(payload['status'],'submitted')
  self.assertEqual(payload['answers']['0'],'Name')
  self.assertEqual(payload['answers']['_replies'][0]['answer'],'Ja, ein Jahr.')
  self.assertNotIn('_pending_question',payload['answers'])
 async def test_application_reply_rejects_missing_session(self):
  obj=SimpleNamespace(db=SimpleNamespace(get=AsyncMock(return_value=[])))
  with self.assertRaises(ValueError):await NovaBot.application_reply(obj,SimpleNamespace(user=SimpleNamespace(id=456)),'session')
 async def test_poll_close_persists_before_discord_update(self):
  row={'id':'poll','version':2,'name':'Vote','data':{'closed':False}}
  changed={**row,'version':3,'data':{'closed':True,'result_pending':True}}
  obj=SimpleNamespace(db=SimpleNamespace(patch=AsyncMock(return_value=[changed])),publish_poll_result=AsyncMock())
  await NovaBot._close_poll(obj,row)
  self.assertEqual(obj.db.patch.call_args.args[2]['data'],changed['data'])
  obj.publish_poll_result.assert_awaited_once_with(changed)
 async def test_poll_close_conflict_does_not_send(self):
  row={'id':'poll','version':2,'data':{}}
  obj=SimpleNamespace(db=SimpleNamespace(patch=AsyncMock(return_value=[])),publish_poll_result=AsyncMock())
  with self.assertRaises(ValueError):await NovaBot._close_poll(obj,row)
  obj.publish_poll_result.assert_not_awaited()
if __name__=='__main__':unittest.main()
