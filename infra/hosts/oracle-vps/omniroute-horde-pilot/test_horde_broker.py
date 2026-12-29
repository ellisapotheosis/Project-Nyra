import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
import unittest,tempfile,json,subprocess,types,sys
from pathlib import Path
from horde_lease import *
from horde_broker import Broker,NAME,IMAGE,PROJECT
from horde_gateway_guard import request_body,backend_body,forward,Denied as GateDenied
class Tests(unittest.TestCase):
 def fake(self,valid=True):
  calls=[]
  def run(argv,**kwargs):
   calls.append((argv,kwargs));j=[{'Id':'a'*64,'Config':{'Image':IMAGE if valid else 'bad','Labels':{'com.docker.compose.project':PROJECT,'com.docker.compose.service':'omniroute'}},'HostConfig':{'NetworkMode':'none','Privileged':False,'ReadonlyRootfs':True},'State':{'Running':True}}] if argv[1]=='inspect' else {'result':'test'}
   return types.SimpleNamespace(stdout=json.dumps(j))
  return calls,run
 def lease(self,d):
  p=Path(d)/'lease';p.write_bytes(canonical(issue('public test',16)));p.chmod(0o600);return p
 def test_exact_fixed_argv_one_shot(self):
  with tempfile.TemporaryDirectory() as d:
   p=self.lease(d);calls,run=self.fake();b=Broker(p,run);self.assertEqual(b.forward(b.expected),{'result':'test'});self.assertEqual(calls[1][0],['docker','exec','-i','--user','1001:1001','a'*64,'node','/app/omni_lease_sender.mjs']);self.assertEqual(json.loads(calls[1][1]['input']),b.expected);self.assertRaises(FileExistsError,b.forward,b.expected);self.assertEqual(len([x for x in calls if x[0][1]=='exec']),1)
 def test_denies_wrong_image_or_body(self):
  with tempfile.TemporaryDirectory() as d:
   calls,run=self.fake(False);b=Broker(self.lease(d),run);self.assertRaises(Denied,b.forward,{**b.expected,'tools':[]});self.assertEqual(calls,[]);self.assertRaises(Denied,b.forward,b.expected);self.assertEqual(len(calls),1)
 def test_gate_no_socket_and_overrides(self):
  x={'model':MODEL,'messages':[{'role':'user','content':'public'}],'max_tokens':16,'stream':False};self.assertRaises(GateDenied,request_body,{**x,'provider':'paid'});self.assertEqual(backend_body({k:v for k,v in x.items() if k!='stream'}),x);self.assertRaises(GateDenied,backend_body,{**x,'stream':True});self.assertRaises(GateDenied,request_body,{k:v for k,v in x.items() if k!='stream'});self.assertRaises(FileNotFoundError,forward,x,'/nonexistent/lease.sock')
