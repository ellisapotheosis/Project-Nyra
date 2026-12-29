#!/usr/bin/env python3
"""Network-none Oracle CPU backend: owner-only Unix socket, no public listener."""
import os,socket,socketserver,stat,signal
from pathlib import Path
from embedding_server import Handler as SharedHandler,MODEL,MAX_BODY
from qualify_oracle_cpu import load_pipeline
SOCKET=Path('/run/nyra-embedding/backend.sock')
KEY=Path('/run/nyra-embedding-auth/backend.key')
def read_key(path):
 fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
 with os.fdopen(fd,'rb') as f:
  st=os.fstat(f.fileno());data=f.read(129)
  if not stat.S_ISREG(st.st_mode) or st.st_uid!=os.getuid() or stat.S_IMODE(st.st_mode)!=0o600 or not 32<=len(data)<=128 or any(x not in b'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-' for x in data):raise ValueError('Invalid owner-only key')
  return data
# The authenticated relay normalizes encoding_format and string/list shape.
# Public request ceiling remains unchanged; only this owner-only UDS hop has
# the bounded extra JSON envelope allowance.
class Handler(SharedHandler):
 max_body=MAX_BODY+64

class Server(socketserver.UnixStreamServer):
 allow_reuse_address=False
 def handle_error(self,*args):pass
 def get_request(self):
  conn,addr=super().get_request();conn.settimeout(5);return conn,addr

def main():
 if any(name!='lo' for _,name in socket.if_nameindex()):raise SystemExit('Network isolation required')
 parent=SOCKET.parent;info=parent.lstat()
 if not stat.S_ISDIR(info.st_mode) or info.st_uid!=os.getuid() or stat.S_IMODE(info.st_mode)!=0o700 or SOCKET.exists() or SOCKET.is_symlink():raise SystemExit('Owner-only socket required')
 key=read_key(KEY);embed,_,_,_=load_pipeline();os.umask(0o077)
 identity=None
 def stop(signum,frame):raise KeyboardInterrupt
 for sig in (signal.SIGINT,signal.SIGTERM):signal.signal(sig,stop)
 try:
  with Server(str(SOCKET),Handler) as server:
   st=SOCKET.lstat();identity=(st.st_dev,st.st_ino);SOCKET.chmod(0o600);server.key=key;server.embed=embed;server.serve_forever(poll_interval=.2)
 except KeyboardInterrupt:pass
 finally:
  try:
   st=SOCKET.lstat()
   if identity==(st.st_dev,st.st_ino) and stat.S_ISSOCK(st.st_mode):SOCKET.unlink()
  except FileNotFoundError:pass
if __name__=='__main__':main()
