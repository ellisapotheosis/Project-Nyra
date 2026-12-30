import socket, socketserver, pathlib, os, selectors, stat
BASE=pathlib.Path(os.environ["NYRA_NATIVE_PILOT_DIR"]).resolve(strict=True)
assert BASE.is_dir() and BASE.stat().st_uid==os.getuid() and stat.S_IMODE(BASE.stat().st_mode)==0o700
P=BASE/"proxy"/"auth.sock"
class Handler(socketserver.BaseRequestHandler):
 def handle(self):
  c=self.request;c.settimeout(10);buf=b""
  try:
   while b"\r\n\r\n" not in buf:
    data=c.recv(4096)
    if not data:return
    buf+=data
    if len(buf)>8192:return
   header,extra=buf.split(b"\r\n\r\n",1)
   first=header.split(b"\r\n",1)[0]
   allowed={b"CONNECT "+host.encode()+b":443 "+version:host for host in ("auth.openai.com","chatgpt.com") for version in (b"HTTP/1.1",b"HTTP/1.0")}
   if first not in allowed:
    c.sendall(b"HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");return
   with socket.create_connection((allowed[first],443),timeout=15) as u:
    c.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
    if extra:u.sendall(extra)
    sel=selectors.DefaultSelector()
    sel.register(c,selectors.EVENT_READ,u);sel.register(u,selectors.EVENT_READ,c)
    while True:
     ready=sel.select(timeout=60)
     if not ready:return
     for key,_ in ready:
      data=key.fileobj.recv(65536)
      if not data:return
      key.data.sendall(data)
  except OSError:return
class Server(socketserver.ThreadingUnixStreamServer):
 daemon_threads=True
if P.exists() or P.is_socket():raise SystemExit("proxy socket exists")
os.umask(0o077)
with Server(str(P),Handler) as server:
 os.chmod(P,0o600);server.serve_forever()
