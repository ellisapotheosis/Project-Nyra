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

 def test_max_serialized_escaped_utf8_and_oversize(self):
  from horde_request_contract import MAX_REQUEST_BYTES,wire_bytes
  for prefix in ('x','"\\\n🙂é'*20,'\x00'*100):
   initial=validate(issue(prefix,16));text=prefix+'a'*(MAX_REQUEST_BYTES-len(wire_bytes(initial)))
   x=issue(text,16);self.assertEqual(len(wire_bytes(validate(x))),MAX_REQUEST_BYTES)
   self.assertRaises(Denied,issue,text+'a',16)
  self.assertRaises(Denied,issue,'\ud800',16)

 def test_python_node_canonical_bytes_agree(self):
  import subprocess
  from horde_request_contract import wire_bytes,MAX_REQUEST_BYTES
  prefix='"\\\n🙂é\u2028\x00'*20;initial=validate(issue(prefix,16));text=prefix+'a'*(MAX_REQUEST_BYTES-len(wire_bytes(initial)));body=validate(issue(text,16));raw=wire_bytes(body)
  js="import fs from 'node:fs';import {wireBody} from './horde-request-contract.mjs';process.stdout.write(wireBody(JSON.parse(fs.readFileSync(0,'utf8'))));"
  got=subprocess.check_output(['node','--input-type=module','-e',js],input=raw,cwd=Path(__file__).resolve().parent);self.assertEqual(got,raw)
