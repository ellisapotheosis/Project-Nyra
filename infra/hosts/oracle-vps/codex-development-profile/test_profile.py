import copy,json,tomllib,unittest
from pathlib import Path
import profile_contract as p
HERE=Path(__file__).resolve().parent
class ProfileTest(unittest.TestCase):
 def configs(self):
  return (tomllib.loads((HERE/"config.toml.example").read_text()),
          tomllib.loads((HERE/"requirements.toml.example").read_text()),
          json.loads((HERE/"openclaw-codex-dev.fragment.json").read_text()))
 def test_exact_templates(self):
  p.validate(*self.configs())
 def test_reject_override(self):
  c,r,o=self.configs()
  for key,value in [("sandbox_mode","danger-full-access"),("approval_policy","never"),("forced_login_method","api"),("model_provider","litellm"),("model","arbitrary"),("mcp_servers",{"shell":{}})]:
   bad={**c,key:value}
   with self.assertRaises(ValueError):p.validate(bad,r,o)
  for k,v in [("network_access",True),("writable_roots",["/"])]:
   bad=copy.deepcopy(c);bad["sandbox_workspace_write"][k]=v
   with self.assertRaises(ValueError):p.validate(bad,r,o)
  bad=copy.deepcopy(r);bad["allowed_sandbox_modes"].append("danger-full-access")
  with self.assertRaises(ValueError):p.validate(c,bad,o)
  for field,value in [("mode","full")]:
   bad=copy.deepcopy(o);bad["tools"]["exec"][field]=value
   with self.assertRaises(ValueError):p.validate(c,r,bad)
  bad=copy.deepcopy(o);bad["acp"]["enabled"]=True
  with self.assertRaises(ValueError):p.validate(c,r,bad)
 def test_isolation_contract(self):
  with self.assertRaises(ValueError):p.validate_receipt({"verified":True})
  receipt=p.IsolationReceipt(*([True]*9));p.validate_receipt(receipt)
  for key in receipt.__dict__:
   bad=p.IsolationReceipt(**{**receipt.__dict__,key:False})
   with self.assertRaises(ValueError):p.validate_receipt(bad)
 def test_plan_does_not_launch(self):
  opts=p.cli_plan(self.configs()[0],p.IsolationReceipt(*([True]*9)))
  self.assertEqual(opts["cwd"],"/work")
  self.assertEqual(opts["argv"],["/opt/codex/bin/codex","-C","/work","--sandbox","workspace-write","--ask-for-approval","on-request"])
  self.assertNotIn("OPENAI_API_KEY",opts["environment"])
  self.assertNotIn("GH_TOKEN",opts["environment"])
  self.assertFalse(opts["authorized_to_launch"])
