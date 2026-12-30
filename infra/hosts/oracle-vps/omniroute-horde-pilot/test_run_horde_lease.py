"""Real SIGTERM exercises cleanup with only fake Docker and relay processes."""
import json,os,signal,subprocess,sys,tempfile,time,unittest
from pathlib import Path
from horde_lease import canonical,issue,marker_for
CHILD=r"""
import json,os,signal,socket,sys,time,subprocess
from pathlib import Path
from run_horde_lease import run_trial,LeaseCancelled
from horde_lease import load
p=Path(sys.argv[1]);mode=sys.argv[2];lease=load(p);cid='a'*64;events=p.parent/'events'
def event(x):
 with events.open('a') as f:f.write(json.dumps(x)+'\n');f.flush()
class FakeBroker:
 def __init__(self):self.lease=lease;self.path=p;self.container_id=None
 def inspect(self,container,running):
  event(['inspect',container,running]);assert container==cid;return cid
 def forward(self,body):raise AssertionError('no provider calls allowed')
class FakeRelay:
 def __init__(self,argv,**kw):
  event(['relay',argv]);code="import socket,sys,time; s=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM); s.bind(sys.argv[1]); s.listen(); time.sleep(120)";self.proc=subprocess.Popen([sys.executable,'-c',code,str(p.parent/'aihorde.sock')],**kw)
 def poll(self):return self.proc.poll()
 def terminate(self):event(['terminate']);self.proc.terminate()
 def wait(self,timeout):event(['wait']);return self.proc.wait(timeout=timeout)
 def kill(self):event(['kill']);self.proc.kill();raise AssertionError('relay ignored SIGTERM')
def fake_run(*argv,**kwargs):
 event(list(argv));
 if mode=='startup' and argv[:2]==('docker','start'):
  print('starting',flush=True);time.sleep(120)
try:run_trial(p,lease,FakeBroker(),cid,p.parent,p.parent,runner=fake_run,popen=FakeRelay)
except LeaseCancelled as e:sys.exit(128+e.signum)
"""
class Cancellation(unittest.TestCase):
 def run_case(self,mode,signum=signal.SIGTERM):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'lease';x=issue('synthetic public',16);p.write_bytes(canonical(x));p.chmod(0o600)
   proc=subprocess.Popen([sys.executable,'-c',CHILD,str(p),mode],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
   try:
    deadline=time.monotonic()+5
    while time.monotonic()<deadline:
     if mode=='startup' and (Path(d)/'events').exists():break
     if mode=='serving' and (Path(d)/'task.sock').exists():break
     if proc.poll() is not None:self.fail(proc.stderr.read())
     time.sleep(.02)
    else:self.fail('fake trial did not become ready')
    proc.send_signal(signum);out,err=proc.communicate(timeout=5);self.assertEqual(proc.returncode,128+signum,err)
   finally:
    if proc.poll() is None:proc.kill();proc.wait()
   calls=[json.loads(line) for line in (Path(d)/'events').read_text().splitlines()];cid='a'*64
   self.assertIn(['docker','start',cid],calls);self.assertIn(['docker','stop','--time','5',cid],calls);self.assertFalse(any(c[:2]==['docker','compose'] for c in calls));self.assertTrue(marker_for(p,x).exists());self.assertFalse((Path(d)/'task.sock').exists());self.assertFalse((Path(d)/'aihorde.sock').exists())
   if mode=='serving':self.assertIn(['terminate'],calls);self.assertIn(['wait'],calls);self.assertNotIn(['kill'],calls)
   else:self.assertFalse(any(c[0]=='relay' for c in calls))
 def test_sigterm_during_start_consumes_and_stops_exact_id(self):self.run_case('startup')
 def test_sigterm_while_armed_consumes_disarms_reaps_and_stops_exact_id(self):self.run_case('serving')

 def test_sigint_while_armed_also_consumes_and_reaps(self):self.run_case('serving',signal.SIGINT)
