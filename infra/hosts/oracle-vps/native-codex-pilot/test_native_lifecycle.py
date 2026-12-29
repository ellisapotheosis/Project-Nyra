import importlib.util,json,os,pathlib,socket,subprocess,sys,tempfile,threading,unittest
HERE=pathlib.Path(__file__).resolve().parent
class Lifecycle(unittest.TestCase):
 def test_exact_stop_only_known_id_and_absence(self):
  with tempfile.TemporaryDirectory() as t:
   root=pathlib.Path(t);(root/'boot').mkdir();bin=root/'bin';bin.mkdir()
   for n in ('native-container','stop-native'):
    x=(HERE/'systemd'/f'{n}.sh.example').read_text().replace('@PILOT_DIR@',str(root)).replace('@OWNER_UID@','1001').replace('@OWNER_GID@','1001')
    (root/'boot'/f'{n}.sh').write_text(x)
   mock=bin/'docker'
   mock.write_text('''#!/usr/bin/env python3
import os,sys,pathlib
a=sys.argv[1:]; p=pathlib.Path(os.environ['CALLS'])
with p.open('a') as f:f.write(' '.join(a)+'\\n')
if a[:4]==['--context','default','container','ls']:
 print(os.environ['NAMES']);sys.exit(0)
if a[:4]==['--context','default','container','inspect']:
 print(os.environ['RUNNING'] if '{{.State.Running}}' in a else os.environ['IDENTITY']);sys.exit(0)
if a[:3]==['--context','default','stop']:sys.exit(0)
sys.exit(2)
''');mock.chmod(0o700)
   cid='a'*64;name='nyra-native-codex-private-pilot';image='ghcr.io/openclaw/openclaw@sha256:909fb2622dd9aa6bf7f64357ecab1a697e03cf2b708fa61ee47658e7ab4c15ae';net='nyra-aio-dev-gateway_native-assistant-private'
   valid=[cid,'/'+name,'v1',image,'1001:1001',json.dumps({net:{}})]
   def run(fields,names=name,running='true'):
    calls=root/'calls';calls.write_text('')
    r=subprocess.run(['bash',str(root/'boot/stop-native.sh')],env={**os.environ,'PATH':str(bin)+':'+os.environ['PATH'],'CALLS':str(calls),'NAMES':names,'IDENTITY':'|'.join(fields),'RUNNING':running},capture_output=True)
    return r.returncode,calls.read_text()
   rc,calls=run(valid);self.assertEqual(rc,0);self.assertIn('stop --time 10 '+cid,calls)
   rc,calls=run(valid,running='false');self.assertEqual(rc,0);self.assertNotIn('stop --time',calls)
   rc,calls=run(valid,names='different');self.assertEqual(rc,0);self.assertNotIn('stop --time',calls)
   for i,v in enumerate(['other','/production','bad','latest','0:0','{}']):
    bad=valid.copy();bad[i]=v;rc,calls=run(bad);self.assertNotEqual(rc,0);self.assertNotIn('stop --time',calls)
 def test_readiness_requires_real_health_not_socket_or_wrong_body(self):
  with tempfile.TemporaryDirectory() as t:
   root=pathlib.Path(t);(root/'gateway-relay').mkdir();p=root/'gateway-relay/gateway.sock'
   code=(HERE/'systemd/wait-native.py.example').read_text().replace('@PILOT_DIR@',str(root))
   namespace={'__name__':'probe'};exec(compile(code,'wait-native.py','exec'),namespace)
   ready=namespace['ready']
   with self.assertRaises(FileNotFoundError):ready()
   def response(status,body):
    with socket.socket(socket.AF_UNIX) as s:
     s.bind(str(p));os.chmod(p,0o600);s.listen()
     def respond():
      c,_=s.accept()
      with c:
       c.recv(4096);c.sendall(f'HTTP/1.1 {status} X\r\nContent-Length: {len(body)}\r\nConnection: close\r\n\r\n'.encode()+body)
     th=threading.Thread(target=respond,daemon=True);th.start()
     result=ready();th.join(2)
    p.unlink();return result
   self.assertFalse(response(503,b'{"ok":true,"status":"live"}'))
   self.assertFalse(response(200,b'{"ok":false,"status":"live"}'))
   self.assertTrue(response(200,b'{"ok":true,"status":"live"}'))
if __name__=='__main__':unittest.main()
