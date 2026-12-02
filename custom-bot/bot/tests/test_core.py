import unittest, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from core import validate_panel,allowed,snowflake,poll_choices
class CoreTests(unittest.TestCase):
 def test_permissions(self):
  self.assertTrue(allowed('owner','backup'));self.assertFalse(allowed(None,'backup'));self.assertFalse(allowed('editor','moderate'));self.assertTrue(allowed('support','ticket_close'))
 def test_snowflake(self):
  self.assertEqual(snowflake('123456789012345678'),123456789012345678)
  for value in ['https://evil','1234','1&status=eq.open']:
   with self.assertRaises(ValueError):snowflake(value)
 def test_embed_limits(self):
  with self.assertRaises(ValueError):validate_panel({'embeds':[{'description':'x'*4097}]})
  with self.assertRaises(ValueError):validate_panel({'embeds':[{'description':'x'*4000},{'description':'x'*3000}]})
  with self.assertRaises(ValueError):validate_panel({'embeds':[{'title':'x'}]*11})
  self.assertEqual(validate_panel({'content':'Hi'})['content'],'Hi')
 def test_link(self):
  with self.assertRaises(ValueError):validate_panel({'buttons':[{'label':'Link','action':'link','url':'javascript:alert(1)'}]})
 def test_votes(self):
  self.assertEqual(poll_choices({'options':['A','B'],'multiple':True},['1','1','0']),[0,1])
  with self.assertRaises(ValueError):poll_choices({'options':['A','B']},['0','1'])
  with self.assertRaises(ValueError):poll_choices({'options':['A'],'role_ids':['42']},['0'],[])
  with self.assertRaises(ValueError):poll_choices({'options':['A'],'closed':True},['0'])
  with self.assertRaises(ValueError):poll_choices({'options':['A'],'ends_at':'2020-01-01T00:00:00Z'},['0'])
 def test_buttons(self):
  with self.assertRaises(ValueError):validate_panel({'buttons':[{'label':'x','action':'delete_everything'}]})
  with self.assertRaises(ValueError):validate_panel({'buttons':[{'label':'x','action':'ticket'}]*26})
 def test_empty(self):
  with self.assertRaises(ValueError):validate_panel({})
if __name__=='__main__':unittest.main()
