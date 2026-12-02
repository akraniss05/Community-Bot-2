import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studio_roles import rank_permissions,role_order,privileged_role,NEW_RANKS,ROLE_STYLE,CREATOR,ADMIN,TICKET_TEAM,DEV_TEAM,RETIRED_COFOUNDER,PROTECTED
from studio_orders import ADMIN_IDS
class RoleTests(unittest.TestCase):
    def test_only_creator_and_admin_have_administrator(self):
        names=[n for n,_ in ROLE_STYLE.values()]+list(NEW_RANKS)
        self.assertEqual({name for name in names if rank_permissions(name).administrator},{'Creator of LiveryLab Studios','Administration'})
        self.assertNotIn(RETIRED_COFOUNDER,ADMIN_IDS)
        self.assertNotIn(CREATOR,ADMIN_IDS)
    def test_hierarchy(self):
        ranks={n:i+10 for i,n in enumerate(NEW_RANKS)}
        order=role_order(ranks,999)
        self.assertEqual(order[:3],[999,CREATOR,ADMIN])
        self.assertLess(order.index(TICKET_TEAM),order.index(ranks['Trial Supporter']))
        self.assertLess(order.index(DEV_TEAM),order.index(ranks['Head Developer']))
        self.assertNotIn(RETIRED_COFOUNDER,order)
    def test_new_roles_protected(self):
        config={'settings':{'studio_rank_ids':{'Trial Supporter':42},'studio_system_role_id':'43'}}
        self.assertTrue(privileged_role(42,config));self.assertTrue(privileged_role(43,config))
        self.assertFalse(privileged_role(44,config))
