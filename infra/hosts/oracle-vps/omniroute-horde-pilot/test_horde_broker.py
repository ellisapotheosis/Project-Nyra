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

 def test_serialized_oversize_denied_before_consume(self):
  from horde_request_contract import MAX_REQUEST_BYTES
  with tempfile.TemporaryDirectory() as d:
   p=self.lease(d);calls,run=self.fake();b=Broker(p,run);oversize={**b.expected,'messages':[{'role':'user','content':'"'*MAX_REQUEST_BYTES}]}
   self.assertRaises(Denied,b.forward,oversize);self.assertEqual(calls,[]);self.assertFalse(marker_for(p,b.lease).exists())
 def test_exact_max_escaped_utf8_through_real_broker_socket(self):
  import threading,time
  from horde_broker import serve
  from horde_request_contract import MAX_REQUEST_BYTES,wire_bytes
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'lease';prefix='"\\\n🙂é'*20;initial=validate(issue(prefix,16));text=prefix+'a'*(MAX_REQUEST_BYTES-len(wire_bytes(initial)));x=issue(text,16);p.write_bytes(canonical(x));p.chmod(0o600)
   calls,run=self.fake();b=Broker(p,run);sock=Path(d)/'s';thread=threading.Thread(target=serve,args=(b,sock),daemon=True);thread.start()
   deadline=time.monotonic()+2
   while not sock.exists() and time.monotonic()<deadline:time.sleep(.01)
   self.assertTrue(sock.is_socket());result=forward(b.expected,str(sock));thread.join(3)
   self.assertFalse(thread.is_alive());self.assertEqual(result['choices'][0]['message']['content'],'test');self.assertEqual(len(calls[1][1]['input'].encode()),MAX_REQUEST_BYTES);self.assertTrue(marker_for(p,x).exists());self.assertFalse(sock.exists())

 def test_missing_contract_mount_denied_before_run(self):
  with tempfile.TemporaryDirectory() as d:
   p=self.lease(d);calls,run=self.fake();b=Broker(p,run);b.required_mounts={'/tools/horde_request_contract.json':Path(d)/'contract.json'};self.assertRaises(Denied,b.inspect);self.assertEqual(len(calls),1);self.assertFalse(marker_for(p,b.lease).exists())

 def test_http_backend_sdk_escaped_max_reconstructed(self):
  import threading,http.client,os
  from unittest.mock import patch
  import horde_gateway_guard as guard
  from horde_request_contract import MAX_REQUEST_BYTES,wire_bytes
  prefix='🙂é"\\\n'*100;initial=validate(issue(prefix,16));text=prefix+'a'*(MAX_REQUEST_BYTES-len(wire_bytes(initial)));body=validate(issue(text,16));sdk={k:v for k,v in body.items() if k!='stream'};raw=json.dumps(sdk,ensure_ascii=True).encode();self.assertGreater(len(raw),MAX_REQUEST_BYTES)
  calls=[]
  def fake_forward(x):calls.append(guard.backend_body(x));return {'result':'mock'}
  with patch.dict(os.environ,{'NYRA_HORDE_GUARD_KEY':'synthetic'}),patch.object(guard,'forward',fake_forward):
   server=guard.http.server.ThreadingHTTPServer(('127.0.0.1',0),guard.Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
   try:
    c=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=2);c.request('POST','/v1/chat/completions',raw,{'Authorization':'Bearer synthetic','Content-Type':'application/json'});r=c.getresponse();r.read();self.assertEqual(r.status,200);c.close();self.assertEqual(calls,[body])
   finally:server.shutdown();server.server_close();thread.join(2)
