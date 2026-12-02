import unittest,sys
from pathlib import Path
from datetime import datetime,timezone
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from features import due,next_schedule,normalize_answer,ticket_transition,application_transition,safe_role
from core import validate_panel
from types import SimpleNamespace
class FeatureTests(unittest.TestCase):
 def test_schedule(self):
  now=datetime(2026,1,1,12,30,tzinfo=timezone.utc)
  self.assertTrue(due('2026-01-01T12:00:00Z',now))
  self.assertFalse(due('2026-01-01T12:00:00',now))
  self.assertEqual(next_schedule('2026-01-01T12:00:00Z',15,now),'2026-01-01T12:45:00+00:00')
  self.assertEqual(next_schedule('2026-01-01T12:00:00Z',0,now),'')
 def test_answer(self):
  self.assertEqual(normalize_answer({'type':'boolean'},'JA'),'Ja')
  self.assertEqual(normalize_answer({'type':'multi','options':['A','B']},'a, B, a'),'A, B')
  with self.assertRaises(ValueError):normalize_answer({'type':'choice','options':['A']},'B')
 def test_ticket_transitions(self):
  self.assertTrue(ticket_transition('open','claim'))
  self.assertFalse(ticket_transition('claimed','claim'))
  with self.assertRaises(ValueError):ticket_transition('open','archive')
  with self.assertRaises(ValueError):ticket_transition('archived','reopen')
 def test_application_transition(self):
  self.assertEqual(application_transition('submitted','accepted'),'accepted')
  with self.assertRaises(ValueError):application_transition('accepted','rejected')
 def test_role_rejects_admin(self):
  class Role:
   id=1;managed=False
   permissions=SimpleNamespace(administrator=True)
   def is_default(self):return False
   def __ge__(self,other):return False
  g=SimpleNamespace(me=SimpleNamespace(top_role=object()))
  self.assertFalse(safe_role(Role(),g))
  self.assertFalse(safe_role(None,g))
 def test_dropdown_limits(self):
  option={'label':'Support','action':'ticket','target':'category'}
  data={'content':'Support','selects':[{'options':[option]}]}
  self.assertEqual(validate_panel(data),data)
  with self.assertRaises(ValueError):validate_panel({'content':'x','selects':[{'options':[option,option]}]})
  with self.assertRaises(ValueError):validate_panel({'content':'x','selects':[{'options':[option]}]*6})
 def test_required_text_length(self):
  with self.assertRaises(ValueError):normalize_answer({'type':'short','required':True},'  ')
  with self.assertRaises(ValueError):normalize_answer({'type':'long','min':4},'abc')
  self.assertEqual(normalize_answer({'type':'short','min':2,'max':4},'abc'),'abc')
  self.assertEqual(normalize_answer({'type':'short','required':False},''),'')
 def test_missing_button_target(self):
  with self.assertRaises(ValueError):validate_panel({'content':'x','buttons':[{'label':'Test','action':'ticket'}]})
 def test_poll_requires_timezone(self):
  from core import poll_choices
  with self.assertRaisesRegex(ValueError,'Zeitzone'):poll_choices({'options':['A','B'],'ends_at':'2099-01-01T10:00:00'},['0'])
if __name__=='__main__':unittest.main()
