"""Owner-only explicit lease activation. No automatic startup or retry."""
import argparse,os,json,time,subprocess,socket,signal,secrets,stat
from pathlib import Path
from horde_lease import load,validate,canonical,Denied
from horde_broker import Broker,serve,NAME
ROOT=Path(__file__).resolve().parent
RELAY=Path(os.environ.get("NYRA_HORDE_RELAY_DIR",str(Path.home()/".nyra-horde-relay"))).expanduser()
BROKER=Path(os.environ.get("NYRA_HORDE_BROKER_DIR",str(Path.home()/".nyra-horde-broker"))).expanduser()
def secure_dir(p):
 p.mkdir(mode=0o700,exist_ok=True);st=p.stat()
 if p.is_symlink() or st.st_uid!=os.getuid() or st.st_mode&0o077:raise Denied('owner-only directory required')
def run(*argv,**kw):return subprocess.run(list(argv),capture_output=True,text=True,check=True,timeout=kw.pop('timeout',30),**kw)
def main(path,armed):
 if not armed:raise Denied('explicit one-task arm required')
 if not hasattr(os,'getuid') or os.getuid()!=1001:raise Denied('verified owner/relay UID mapping required')
 lease=load(path);validate(lease);marker=Path(path).with_name(lease['task_id']+'.consumed')
 if marker.exists():raise Denied('lease consumed')
 for d in (RELAY,BROKER):secure_dir(d)
 for p in (RELAY/'aihorde.sock',BROKER/'task.sock'):
  if p.exists() or p.is_symlink():raise Denied('existing socket; no overwrite')
 # Require trial-owned container stopped, exact name/project/image; no other host action.
 inspect=run('docker','inspect',NAME);j=json.loads(inspect.stdout)[0]
 if j['State']['Running'] or j['Config']['Labels'].get('com.docker.compose.project')!='nyra-omniroute-hardcap' or j['Config']['Image']!='docker.io/cheaperinference/omniroute@sha256:13cbf8398a44407217c833a6528537ef68fe4d1000197121029fae3cfbf2c681':raise Denied('existing trial container not stopped/verified')
 env=ROOT/'.env.synthetic';st=env.stat()
 if env.is_symlink() or st.st_uid!=os.getuid() or st.st_mode&0o077:raise Denied('trial env permissions')
 # Parse only the explicit relay directory key, never emit env contents.
 entries=[line.partition('=')[2].strip() for line in env.read_text().splitlines() if line.startswith('NYRA_HORDE_RELAY_DIR=')]
 if len(entries)!=1 or Path(entries[0]).expanduser().resolve()!=RELAY.resolve():raise Denied('relay directory differs from reviewed trial env')
 cmd=['docker','compose','--project-directory',str(ROOT),'--env-file',str(env),'-f',str(ROOT/'compose.yml'),'--profile','offline-horde-qualification'];relay=None;cid=None
 try:
  run(*cmd,'up','-d','--pull','never','omniroute',timeout=60)
  b=Broker(path);cid=b.inspect();deadline=time.monotonic()+60
  while time.monotonic()<deadline:
   try:run('docker','exec',cid,'node','-e',"fetch('http://127.0.0.1:20128/api/health').then(r=>{if(!r.ok)process.exit(1)})",timeout=5);break
   except subprocess.SubprocessError:time.sleep(1)
  else:raise Denied('router not ready')
  # Setup reviewed source and lease via stdin, no owner/provider keys transmitted.
  run('docker','exec','-i','--user','1001:1001',cid,'node','--input-type=module','-e',(ROOT/'provision_lease.mjs').read_text(),input=canonical(lease).decode(),timeout=45)
  # Recheck expiry immediately before opening the only outbound permit.
  validate(lease);log=open(RELAY/(lease['task_id']+'.counts'),'x');os.chmod(log.name,0o600)
  relay=subprocess.Popen(['python3',str(ROOT.parent/'tools'/'fixed_connect_omni.py'),'--host','oai.aihorde.net','--socket',str(RELAY/'aihorde.sock'),'--armed','--max-upstreams','1'],stdout=log,stderr=log,start_new_session=True)
  time.sleep(.25)
  if not (RELAY/'aihorde.sock').is_socket():raise Denied('relay unavailable')
  print('One owner-reviewed public lease ready, expires in at most 15 minutes; send exact approved body via scoped gateway key.',flush=True)
  serve(b,BROKER/'task.sock')
 finally:
  if cid:
   try:run('docker','stop','--time','5',cid,timeout=15)
   except subprocess.SubprocessError:pass
  else:
   # Only this preverified isolated Compose project; no generic container stop.
   try:run(*cmd,'stop','-t','5','omniroute',timeout=15)
   except subprocess.SubprocessError:pass
  if relay:
   relay.terminate();relay.wait(timeout=5)
  for p in (RELAY/'aihorde.sock',BROKER/'task.sock'):
   if p.exists() and p.is_socket():p.unlink()
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('lease',type=Path);p.add_argument('--arm-one-public-task',action='store_true',required=True);a=p.parse_args();main(a.lease,a.arm_one_public_task)
