import unittest,tempfile,time,os,json
from pathlib import Path
from horde_lease import *
class Lease(unittest.TestCase):
 def test_exact(self):
  x=issue('public fixture',16,100);self.assertEqual(validate(x,100),{"model":MODEL,"messages":[{"role":"user","content":"public fixture"}],"max_tokens":16,"stream":False})
 def test_denials(self):
  for k,v in (("model","auto"),("owner_reviewed",False),("data_class","private"),("max_tokens",257),("expires_at",1001),("messages",[{"role":"system","content":"x"}]),("sha256","tamper")):
   x=issue('fixture',16,100);x[k]=v;self.assertRaises(Denied,validate,x,100)
  self.assertRaises(Denied,validate,issue('x',16,100),1000)
 def test_one_shot(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'lease';p.write_bytes(canonical(issue('fixture',16)));p.chmod(0o600);consume(p);self.assertRaises(FileExistsError,consume,p)
 def test_owner_permissions(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'lease';p.write_bytes(canonical(issue('fixture',16)));p.chmod(0o644);self.assertRaises(Denied,load,p)
