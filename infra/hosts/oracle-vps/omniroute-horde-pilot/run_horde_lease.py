"""Owner-only explicit lease activation. No automatic startup or retry."""
import argparse,os,json,time,subprocess,signal,stat,fcntl
from pathlib import Path
from horde_lease import load,validate,canonical,Denied,mark_consumed,marker_for,block_termination_signals
from horde_broker import Broker,serve,NAME
ROOT=Path(__file__).resolve().parent
RELAY=Path(os.environ.get("NYRA_HORDE_RELAY_DIR",str(Path.home()/".nyra-horde-relay"))).expanduser()
BROKER=Path(os.environ.get("NYRA_HORDE_BROKER_DIR",str(Path.home()/".nyra-horde-broker"))).expanduser()
class LeaseCancelled(BaseException):
 def __init__(self,signum):self.signum=signum

def secure_dir(p):
 p.mkdir(mode=0o700,exist_ok=True);st=p.stat()
 if p.is_symlink() or st.st_uid!=os.getuid() or st.st_mode&0o077:raise Denied('owner-only directory required')
def run(*argv,**kw):return subprocess.run(list(argv),capture_output=True,text=True,check=True,timeout=kw.pop('timeout',30),**kw)
def socket_identity(p):
 try:
  st=p.lstat()
  if stat.S_ISSOCK(st.st_mode) and st.st_uid==os.getuid():return st.st_dev,st.st_ino
 except FileNotFoundError:pass
 return None

def run_trial(path,lease,b,cid,relay_dir,broker_dir,runner=run,popen=subprocess.Popen,serve_fn=serve):
 # Signal handler raises through blocking accept/exec and always enters finally.
 # Holding the exact verified ID before start prevents cleanup from selecting a
 # replacement container by name or using a broad Compose stop.
 cleaning=False;publishing=False;pending_signal=None
 def cancel(signum,frame):
  nonlocal pending_signal
  if cleaning:return
  if publishing:pending_signal=signum;return
  raise LeaseCancelled(signum)
 previous={sig:signal.getsignal(sig) for sig in (signal.SIGTERM,signal.SIGINT)}
 relay=None;relay_id=None;log=None;start_attempted=False;errors=[]
 try:
  with block_termination_signals():
   for sig in previous:signal.signal(sig,cancel)
  start_attempted=True
  runner('docker','start',cid,timeout=60)
  b.inspect(container=cid,running=True);b.container_id=cid;deadline=time.monotonic()+60
  while time.monotonic()<deadline:
   try:runner('docker','exec',cid,'node','-e',"fetch('http://127.0.0.1:20128/api/health').then(r=>{if(!r.ok)process.exit(1)})",timeout=5);break
   except subprocess.SubprocessError:time.sleep(1)
  else:raise Denied('router not ready')
  runner('docker','exec','-i','--user','1001:1001',cid,'node','/app/provision_lease.mjs',input=canonical(lease).decode(),timeout=45)
  validate(lease)
  # Defer raising only while process/socket ownership is being published.
  # Do not block OS signals across Popen: the relay child inherits the mask.
  publishing=True
  try:
   log=open(relay_dir/(lease['task_id']+'.counts'),'x');os.chmod(log.name,0o600)
   relay=popen(['python3',str(ROOT.parent/'tools'/'fixed_connect_omni.py'),'--host','oai.aihorde.net','--socket',str(relay_dir/'aihorde.sock'),'--armed','--max-upstreams','1'],stdout=log,stderr=log,start_new_session=True)
   time.sleep(.25);relay_id=socket_identity(relay_dir/'aihorde.sock')
   if relay_id is None:raise Denied('relay unavailable')
  finally:publishing=False
  if pending_signal is not None:raise LeaseCancelled(pending_signal)
  print('One owner-reviewed public lease ready, expires in at most 15 minutes; send exact approved body via scoped gateway key.',flush=True)
  serve_fn(b,broker_dir/'task.sock')
 finally:
  # A second signal must not interrupt disarm/reaping. Restore the previous
  # dispositions only after cleanup is complete. A cancelled/expired/failed
  # activation is terminal even if its broker never received the request.
  cleaning=True
  for sig in previous:signal.signal(sig,signal.SIG_IGN)
  try:
   try:mark_consumed(path,lease)
   except FileExistsError:pass
   except OSError:errors.append('lease marker')
   if relay is not None:
    try:
     if relay.poll() is None:relay.terminate()
     try:relay.wait(timeout=5)
     except subprocess.TimeoutExpired:relay.kill();relay.wait(timeout=5)
    except (OSError,subprocess.SubprocessError):errors.append('relay reap')
    # Only unlink the socket we observed from this process, never another inode.
    sp=relay_dir/'aihorde.sock'
    if relay_id is not None and socket_identity(sp)==relay_id:
     try:sp.unlink()
     except OSError:errors.append('relay socket')
   if log:
    try:log.close()
    except OSError:errors.append('relay log close')
   if start_attempted:
    try:
     b.inspect(container=cid,running=None)
     runner('docker','stop','--time','5',cid,timeout=15)
     b.inspect(container=cid,running=False)
    except (Denied,OSError,ValueError,KeyError,IndexError,subprocess.SubprocessError):errors.append('exact container stop')
  finally:
   for sig,handler in previous.items():signal.signal(sig,handler)
  if errors:raise Denied('cleanup incomplete: '+', '.join(errors))

def main(path,armed):
 if not armed:raise Denied('explicit one-task arm required')
 if not hasattr(os,'getuid') or os.getuid()!=1001:raise Denied('verified owner/relay UID mapping required')
 lease=load(path);validate(lease)
 if marker_for(path,lease).exists():raise Denied('lease consumed')
 for d in (RELAY,BROKER):secure_dir(d)
 # One operator activation per relay directory; no concurrent lease may start
 # or stop the same trial container while the lock is held.
 lockfd=os.open(RELAY/'.activation.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
 try:
  st=os.fstat(lockfd)
  if st.st_uid!=os.getuid() or not stat.S_ISREG(st.st_mode) or st.st_mode&0o077:raise Denied('activation lock permissions')
  try:fcntl.flock(lockfd,fcntl.LOCK_EX|fcntl.LOCK_NB)
  except BlockingIOError:raise Denied('another activation owns the trial') from None
  if marker_for(path,lease).exists():raise Denied('lease consumed')
  for sp in (RELAY/'aihorde.sock',BROKER/'task.sock'):
   if sp.exists() or sp.is_symlink():raise Denied('existing socket; no overwrite')
  env=ROOT/'.env.synthetic';st=env.stat()
  if env.is_symlink() or st.st_uid!=os.getuid() or st.st_mode&0o077:raise Denied('trial env permissions')
  entries=[line.partition('=')[2].strip() for line in env.read_text().splitlines() if line.startswith('NYRA_HORDE_RELAY_DIR=')]
  if len(entries)!=1 or Path(entries[0]).expanduser().resolve()!=RELAY.resolve():raise Denied('relay directory differs from reviewed trial env')
  b=Broker(path)
  if b.lease!=lease:raise Denied('lease changed before activation')
  b.required_mounts={'/run/nyra-relay':RELAY,'/app/omni-fixture-guard.mjs':ROOT/'omni-fixture-guard.mjs','/app/omni-hardcap.mjs':ROOT/'omni-hardcap.mjs','/app/omni_lease_sender.mjs':ROOT/'omni_lease_sender.mjs','/app/horde-request-contract.mjs':ROOT/'horde-request-contract.mjs','/tools/horde_request_contract.json':ROOT.parent/'tools'/'horde_request_contract.json','/app/provision_lease.mjs':ROOT/'provision_lease.mjs'}
  cid=b.inspect(container=NAME,running=False)
  # Require explicit owner-created/recreated, reviewed stopped container. Do not
  # let runner compose up recreate resources or lose the exact container ID.
  run_trial(path,lease,b,cid,RELAY,BROKER)
 finally:os.close(lockfd)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('lease',type=Path);p.add_argument('--arm-one-public-task',action='store_true',required=True);a=p.parse_args()
 try:main(a.lease,a.arm_one_public_task)
 except LeaseCancelled as error:raise SystemExit(128+error.signum) from None
