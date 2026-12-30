#!/usr/bin/env python3
"""Staged fixed authenticated host-loopback relay; no dynamic destination."""
import hmac
import http.client
import os
import socket
import stat
from http.server import BaseHTTPRequestHandler
from embedding_server import P, MAX_BODY, Server, read_key
from qualify_cpu import private_dir
PORT=21438
SOCKET=P/"embedding.sock"
MAX_RESPONSE=192*1024
def edge_key():
    fd=os.open(P/"embedding-edge-key.local",os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    with os.fdopen(fd,"rb") as f:
        info=os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.getuid() or stat.S_IMODE(info.st_mode)!=0o600 or not 32<=info.st_size<=128:
            raise ValueError("Invalid edge key")
        key=f.read().strip()
        if not 32<=len(key)<=128 or any(c not in b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-" for c in key):raise ValueError("Invalid edge key")
        return key
def fixed_path(method,path):
    if path.startswith("/embedding/"):path=path[len("/embedding"):]
    if (method,path) in {("GET","/v1/models"),("POST","/v1/embeddings")}:
        return path
    raise ValueError("Path denied")
class UnixConnection(http.client.HTTPConnection):
    def __init__(self):super().__init__("localhost",timeout=6)
    def connect(self):
        info=SOCKET.lstat()
        if not stat.S_ISSOCK(info.st_mode) or info.st_uid!=os.getuid() or stat.S_IMODE(info.st_mode)!=0o600:
            raise OSError("Invalid private socket")
        sock=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM);sock.settimeout(self.timeout)
        try:sock.connect(str(SOCKET));self.sock=sock
        except BaseException:sock.close();raise
def upstream(method,path,body,backend_key):
    # Only fixed AF_UNIX destination; forward no incoming identity/cookie/etc.
    conn=UnixConnection()
    try:
        headers={"Authorization":"Bearer "+backend_key.decode("ascii"),"Host":"localhost","Connection":"close"}
        if method=="POST":headers["Content-Type"]="application/json"
        conn.request(method,path,body=body,headers=headers)
        resp=conn.getresponse()
        data=resp.read(MAX_RESPONSE+1)
        if len(data)>MAX_RESPONSE or resp.status not in (200,400,401,404,413,415,503):raise OSError("Invalid backend response")
        return resp.status,data
    finally:conn.close()
class RelayHandler(BaseHTTPRequestHandler):
    server_version="NyraCPUEmbeddingRelay"
    sys_version=""
    def log_message(self,*args):pass
    def log_error(self,*args):pass
    def send_bytes(self,status,data):
        self.send_response(status);self.send_header("Content-Type","application/json");self.send_header("Cache-Control","no-store")
        self.send_header("Connection","close");self.send_header("Content-Length",str(len(data)));self.end_headers();self.close_connection=True
        try:self.wfile.write(data)
        except (BrokenPipeError,ConnectionResetError):pass
    def relay(self):
        auth=self.headers.get_all("Authorization",[])
        try:ok=len(auth)==1 and hmac.compare_digest(auth[0].encode("ascii"),b"Bearer "+self.server.edge_key)
        except UnicodeError:ok=False
        if not ok:return self.send_bytes(401,b'{"error":"Unauthorized"}')
        try:path=fixed_path(self.command,self.path)
        except ValueError:return self.send_bytes(404,b'{"error":"Not found"}')
        if self.headers.get_all("Transfer-Encoding"):return self.send_bytes(400,b'{"error":"Invalid body framing"}')
        lengths=self.headers.get_all("Content-Length",[])
        body=None
        if self.command=="POST":
            if len(lengths)!=1 or not lengths[0].isascii() or not lengths[0].isdigit() or len(lengths[0])>8:return self.send_bytes(400,b'{"error":"Invalid length"}')
            n=int(lengths[0])
            if not 1<=n<=MAX_BODY:return self.send_bytes(413,b'{"error":"Body too large"}')
            if self.headers.get_content_type()!="application/json":return self.send_bytes(415,b'{"error":"Expected JSON"}')
            try:body=self.rfile.read(n)
            except TimeoutError:return self.send_bytes(400,b'{"error":"Incomplete body"}')
            if len(body)!=n:return self.send_bytes(400,b'{"error":"Incomplete body"}')
        elif lengths and lengths!=["0"]:return self.send_bytes(400,b'{"error":"Body denied"}')
        try:status,data=upstream(self.command,path,body,self.server.backend_key)
        except (OSError,http.client.HTTPException):return self.send_bytes(502,b'{"error":"Embedding backend unavailable"}')
        self.send_bytes(status,data)
    def do_GET(self):self.relay()
    def do_POST(self):self.relay()
def main():
    private_dir(P)
    outer=edge_key();backend=read_key()
    if hmac.compare_digest(outer,backend):raise ValueError("Keys must be distinct")
    with Server(("127.0.0.1",PORT),RelayHandler) as server:
        server.edge_key=outer;server.backend_key=backend
        server.serve_forever(poll_interval=.2)
if __name__=="__main__":main()
