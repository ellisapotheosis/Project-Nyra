#!/usr/bin/env python3
"""Future-boot-only lifecycle for exact precreated Oracle embedding containers.
No image pulls, model downloads, inference, network creation or broad compose actions.
"""
import argparse,errno,fcntl,hashlib,http.client,json,os,shutil,signal,socket,stat,subprocess,time
from pathlib import Path
ROOT=Path(__file__).resolve().parent;MANIFEST=ROOT/'embedding-boot-manifest.json';STATE=ROOT/'boot-state';SOCK=ROOT/'uds/backend.sock';KEYS=ROOT/'keys';DOCKER='/usr/bin/docker'
class Denied(Exception):pass
class Cancelled(BaseException):pass

def owned(path,mode,kind):
 st=path.lstat()
 if st.st_uid!=os.getuid() or stat.S_IMODE(st.st_mode)!=mode or not kind(st.st_mode):raise Denied('owner-only state required')
 return st

def docker(*args,timeout=10):
 r=subprocess.run([DOCKER,*args],capture_output=True,text=True,check=True,timeout=timeout)
 return r.stdout

def manifest():
 if os.getuid()!=1001:raise Denied('verified UID mapping required')
 for d in (ROOT,STATE,SOCK.parent,KEYS):owned(d,0o700,stat.S_ISDIR)
 owned(MANIFEST,0o600,stat.S_ISREG);m=json.loads(MANIFEST.read_text())
 if m.get('version')!=1 or m.get('model')!='nyra-embed-bge-mean-int8-v1' or set(m.get('containers',{}))!={'backend','relay'}:raise Denied('manifest identity')
 return m

def verify_files(m):
 expected=set(m['files'])|set(m['symlinks']);actual=set()
 for base in (ROOT/'runtime/venv',ROOT/'infra/hosts/worker-rtx5090/embedding-pilot'):
  for path in base.rglob('*'):
   if (base/'assets') in path.parents or path==base/'assets':continue
   if path.is_symlink() or path.is_file():actual.add(str(path.relative_to(ROOT)))
 expected_tree={x for x in expected if x.startswith(('runtime/venv/','infra/hosts/worker-rtx5090/embedding-pilot/'))}
 if actual!=expected_tree:raise Denied('runtime/import tree changed')
 for name,digest in m['files'].items():
  p=ROOT/name
  if p.is_symlink() or not p.resolve().is_relative_to(ROOT) or not p.is_file():raise Denied('source path changed')
  with p.open('rb') as f:
   if hashlib.file_digest(f,'sha256').hexdigest()!=digest:raise Denied('source/runtime hash changed')
 for name,target in m['symlinks'].items():
  p=ROOT/name
  if not p.is_symlink() or os.readlink(p)!=target or not p.resolve().is_relative_to(ROOT):raise Denied('runtime symlink changed')
 for n in ('backend.key','relay.key'):owned(KEYS/n,0o600,stat.S_ISREG)
 if (KEYS/'backend.key').read_bytes()==(KEYS/'relay.key').read_bytes():raise Denied('independent keys required')

def inspect(role,m):
 c=m['containers'][role];j=json.loads(docker('inspect',c['id']))[0];h=j['HostConfig'];cfg=j['Config'];mounts={x['Destination']:{'source':x['Source'],'rw':x['RW']} for x in j['Mounts']}
 if j['Id']!=c['id'] or j['Name'].lstrip('/')!=c['name'] or j['Image']!=c['image_id'] or cfg['Image']!=c['image_ref'] or cfg['Labels'].get('org.nyra.pilot')!='oracle-cpu-embedding' or h['NetworkMode']!=c['network'] or h['NanoCpus']!=c['nano_cpus'] or h['Memory']!=c['memory'] or h['MemorySwap']!=c['memory_swap'] or h['Privileged'] or not h['ReadonlyRootfs'] or h['PortBindings'] or h['RestartPolicy']['Name']!='no' or h['LogConfig']['Type']!='none' or set(h.get('CapDrop') or [])!={'ALL'} or 'no-new-privileges:true' not in (h.get('SecurityOpt') or []) or mounts!=c['mounts']:raise Denied('exact container contract changed')
 return j['State']['Running'] is True

def network(m):
 n=m['network'];j=json.loads(docker('network','inspect',n['name']))[0]
 if j['Id']!=n['id'] or not j['Internal'] or j['EnableIPv6']:raise Denied('embedding bridge identity changed')
 for cid,peer in j['Containers'].items():
  if peer['Name'] not in n['allowed_peers']:raise Denied('unexpected embedding bridge peer')
  if peer['Name']==m['containers']['relay']['name'] and cid!=m['containers']['relay']['id']:raise Denied('relay peer identity changed')
  if peer['Name']=='nyra-aio-dev-gateway-model-gateway-1':
   labels=json.loads(docker('inspect',cid))[0]['Config']['Labels']
   if labels.get('com.docker.compose.project')!='nyra-aio-dev-gateway' or labels.get('com.docker.compose.service')!='model-gateway':raise Denied('wrong gateway peer')

def stale_socket():
 try:st=owned(SOCK,0o600,stat.S_ISSOCK)
 except FileNotFoundError:return
 s=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM);s.settimeout(1)
 try:rc=s.connect_ex(str(SOCK))
 finally:s.close()
 if rc not in (errno.ECONNREFUSED,errno.ENOENT):raise Denied('socket still active or ambiguous')
 try:after=SOCK.lstat()
 except FileNotFoundError:return
 if (st.st_dev,st.st_ino)!=(after.st_dev,after.st_ino):raise Denied('socket replaced')
 SOCK.unlink()
class UnixHTTP(http.client.HTTPConnection):
 def connect(self):
  s=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM);s.settimeout(3)
  try:s.connect(str(SOCK))
  except BaseException:s.close();raise
  self.sock=s

def backend_ready(m):
 if not inspect('backend',m):return False
 try:owned(SOCK,0o600,stat.S_ISSOCK)
 except FileNotFoundError:return False
 c=UnixHTTP('localhost',timeout=3)
 try:
  c.request('GET','/v1/models',headers={'Authorization':'Bearer '+(KEYS/'backend.key').read_text(),'Connection':'close'});r=c.getresponse();j=json.loads(r.read(4097));return r.status==200 and [x['id'] for x in j['data']]==[m['model']]
 except (OSError,ValueError,KeyError,http.client.HTTPException):return False
 finally:c.close()

def relay_ready(m):
 if not inspect('relay',m):return False
 code="import http.client,json,pathlib; k=pathlib.Path('/run/nyra-embedding-auth/relay.key').read_text(); c=http.client.HTTPConnection('127.0.0.1',18081,timeout=3); c.request('GET','/v1/models',headers={'Authorization':'Bearer '+k}); r=c.getresponse(); j=json.loads(r.read(4097)); assert r.status==200 and [x['id'] for x in j['data']]==['nyra-embed-bge-mean-int8-v1']"
 try:docker('exec',m['containers']['relay']['id'],'python','-c',code,timeout=8);return True
 except subprocess.SubprocessError:return False

def wait_ready(check,m):
 deadline=time.monotonic()+35
 while time.monotonic()<deadline:
  if check(m):return
  time.sleep(.5)
 raise Denied('catalog readiness timeout')

def resources():
 available=int(next(x.split()[1] for x in Path('/proc/meminfo').read_text().splitlines() if x.startswith('MemAvailable:')))
 if available<6*1024*1024 or shutil.disk_usage(ROOT).free<50_000_000_000 or os.getloadavg()[0]>=4:raise Denied('host resource guard')

def docker_ready():
 end=time.monotonic()+45
 while time.monotonic()<end:
  try:docker('info','--format','{{.ServerVersion}}',timeout=4);return
  except subprocess.SubprocessError:time.sleep(1)
 raise Denied('Docker not ready')

def stop_exact(role,m):
 if inspect(role,m):docker('stop','--time','5',m['containers'][role]['id'],timeout=12)
 if inspect(role,m):raise Denied('container stop not verified')

def state_file(m):return {'version':1,'backend':m['containers']['backend']['id'],'relay':m['containers']['relay']['id']}

def start(m):
 docker_ready();verify_files(m);network(m);resources()
 if any(inspect(role,m) for role in ('backend','relay')):raise Denied('existing manually running candidate; do not replace')
 state=STATE/'active.json'
 if state.exists():
  owned(state,0o600,stat.S_ISREG)
  if json.loads(state.read_text())!=state_file(m):raise Denied('unknown boot ownership state')
  archived=STATE/('stale-'+str(time.time_ns())+'.json');state.rename(archived)
 stale_socket();attempted=[];previous={s:signal.getsignal(s) for s in (signal.SIGTERM,signal.SIGINT)};cleaning=False
 def cancel(signum,frame):
  if not cleaning:raise Cancelled()
 try:
  for s in previous:signal.signal(s,cancel)
  for role,ready in (('backend',backend_ready),('relay',relay_ready)):
   attempted.append(role);docker('start',m['containers'][role]['id'],timeout=30);wait_ready(ready,m)
  network(m);fd=os.open(state,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
  try:os.write(fd,json.dumps(state_file(m)).encode());os.fsync(fd)
  finally:os.close(fd)
  print('Oracle CPU embedding standby ready; authenticated catalog only, no inference')
 except BaseException:
  cleaning=True;errors=[]
  for role in reversed(attempted):
   try:stop_exact(role,m)
   except (Denied,OSError,subprocess.SubprocessError):errors.append(role)
  if not errors and 'backend' in attempted:
   try:stale_socket()
   except Denied:errors.append('socket')
  if errors:raise Denied('cleanup incomplete: '+','.join(errors)) from None
  raise
 finally:
  for s,h in previous.items():signal.signal(s,h)

def stop(m):
 state=STATE/'active.json'
 if not state.exists():print('No boot-owned candidate to stop');return
 owned(state,0o600,stat.S_ISREG)
 if json.loads(state.read_text())!=state_file(m):raise Denied('unknown boot ownership state')
 for role in ('relay','backend'):stop_exact(role,m)
 stale_socket();state.unlink();print('Stopped exact boot-owned embedding candidate')

def main():
 p=argparse.ArgumentParser();p.add_argument('action',choices=['check','start','stop']);a=p.parse_args();m=manifest()
 if a.action=='check':verify_files(m);network(m);running={role:inspect(role,m) for role in ('backend','relay')};print(json.dumps({'verified':'source/venv hashes, exact immutable containers, internal bridge','running':running,'no_start_stop_or_inference':True}));return
 fd=os.open(STATE/'lifecycle.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
 try:
  st=os.fstat(fd)
  if st.st_uid!=os.getuid() or stat.S_IMODE(st.st_mode)!=0o600 or not stat.S_ISREG(st.st_mode):raise Denied('lifecycle lock identity')
  fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
  if a.action=='start':start(m)
  else:stop(m)
 finally:os.close(fd)
if __name__=='__main__':
 try:main()
 except (Denied,Cancelled,OSError,subprocess.SubprocessError) as e:raise SystemExit(str(e) if isinstance(e,Denied) else 'Embedding lifecycle operation failed closed') from None
