"""Owner-started one-shot broker, no Docker socket passed to app/agent."""
import argparse,os,socket,struct,subprocess,json,re,stat,time
from pathlib import Path
from horde_lease import load,consume,validate,Denied
IMAGE="docker.io/cheaperinference/omniroute@sha256:13cbf8398a44407217c833a6528537ef68fe4d1000197121029fae3cfbf2c681"
NAME="nyra-omniroute-hardcap-omniroute-1"
PROJECT="nyra-omniroute-hardcap"
class Broker:
 def __init__(self,lease_path,runner=subprocess.run):self.path=Path(lease_path);self.run=runner;self.lease=load(self.path);self.expected=validate(self.lease)
 def inspect(self):
  a=self.run(['docker','inspect',NAME],capture_output=True,text=True,timeout=5,check=True);j=json.loads(a.stdout)[0];id=j.get('Id','');cfg=j.get('Config',{});host=j.get('HostConfig',{});labels=cfg.get('Labels',{})
  if not re.fullmatch(r'[0-9a-f]{64}',id) or cfg.get('Image')!=IMAGE or labels.get('com.docker.compose.project')!=PROJECT or labels.get('com.docker.compose.service')!='omniroute' or host.get('NetworkMode')!='none' or host.get('Privileged') is not False or host.get('ReadonlyRootfs') is not True or not j.get('State',{}).get('Running'):raise Denied('container mismatch')
  return id
 def forward(self,body):
  if body!=self.expected:raise Denied('lease request mismatch')
  validate(self.lease);cid=self.inspect();fresh=consume(self.path)
  if fresh!=self.lease:raise Denied('lease changed')
  r=self.run(['docker','exec','-i','--user','1001:1001',cid,'node','/app/omni_lease_sender.mjs'],input=json.dumps(self.expected,separators=(',',':')),capture_output=True,text=True,timeout=135,check=True)
  if len(r.stdout.encode())>17000:raise Denied('oversized reply')
  j=json.loads(r.stdout)
  if set(j)!={'result'} or type(j['result']) is not str or len(j['result'].encode())>16384:raise Denied('invalid reply')
  return j

def serve(broker,sockpath):
 p=Path(sockpath);st=p.parent.stat();
 if st.st_uid!=os.getuid() or st.st_mode&0o077 or p.exists() or p.is_symlink():raise Denied('socket directory')
 s=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM);s.bind(str(p));os.chmod(p,0o600);s.listen(2);s.settimeout(max(1,broker.lease['expires_at']-time.time()));
 try:
  while time.time()<broker.lease['expires_at']:
   c,_=s.accept();c.settimeout(5)
   with c:
    try:
     _,uid,_=struct.unpack('3i',c.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,struct.calcsize('3i')))
     if uid!=os.getuid():raise Denied('peer')
     raw=c.makefile('rb').readline(8193)
     if len(raw)>8192 or not raw.endswith(b'\n'):raise Denied('request size')
     body=json.loads(raw);out=broker.forward(body);c.sendall(json.dumps(out,separators=(',',':')).encode()+b'\n');return
    except (Denied,ValueError,subprocess.SubprocessError,FileExistsError):
     c.sendall(b'{"error":"unavailable"}\n')
     if (broker.path.parent/(broker.lease['task_id']+'.consumed')).exists():return
 finally:s.close();p.unlink(missing_ok=True)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('lease');p.add_argument('socket');a=p.parse_args();serve(Broker(a.lease),a.socket)
