"""Optional fixed local text admission contract. Source-only; not deployed.

Owner monitor and explicit rearm issue atomic state; no request can write it.
This narrow buffered proposal does not yet support SSE/tools/multimodal.
"""
import contextlib
import fcntl
import hmac
import http.client
import json
import os
import pathlib
import re
import secrets
import socket
import stat
import tempfile
import threading
import time
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODEL="Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K"
UPSTREAM_HOST="127.0.0.1"
UPSTREAM_PORT=21436
LISTEN_PORT=21440
AGE_NS=12_000_000_000
OVERALL_NS=60_000_000_000
DRAIN_NS=10_000_000_000
BODY_MAX=32768
RESPONSE_MAX=1024*1024
GENERATION=re.compile(r"[0-9a-f]{32}\Z")

class Denied(Exception):
    def __init__(self,status=503,reason="Admission denied"):
        super().__init__(reason);self.status=status

def private_dir(path):
    info=path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid!=os.getuid() or stat.S_IMODE(info.st_mode)!=0o700:
        raise Denied()
def private_fd(path,flags=os.O_RDONLY):
    fd=os.open(path,flags|os.O_NOFOLLOW|os.O_NONBLOCK)
    try:
        info=os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.getuid() or stat.S_IMODE(info.st_mode)!=0o600:raise Denied()
        return fd
    except BaseException:
        os.close(fd);raise
def fingerprint(info):
    return (info.st_dev,info.st_ino,info.st_size,info.st_mtime_ns,info.st_ctime_ns)
def read_small(path,limit):
    fd=private_fd(path)
    with os.fdopen(fd,"rb") as r:
        before=os.fstat(r.fileno())
        if before.st_size>limit:raise Denied()
        raw=r.read(limit+1)
        if len(raw)>limit or fingerprint(os.fstat(r.fileno()))!=fingerprint(before) or fingerprint(path.lstat())!=fingerprint(before):raise Denied()
        return raw
def decode(raw):
    def unique(items):
        out={}
        for k,v in items:
            if k in out:raise ValueError("Duplicate field")
            out[k]=v
        return out
    def invalid(_):raise ValueError("Nonfinite JSON")
    return json.loads(raw.decode("utf-8"),object_pairs_hook=unique,parse_constant=invalid)
def valid_generation(g):
    return type(g) is str and GENERATION.fullmatch(g) is not None
@dataclass(frozen=True)
class OwnerState:
    generation:str
    mode:str
    updated_ns:int
    mode_since_ns:int
    stable_samples:int
    rearm_nonce:str|None
def parse_state(raw):
    try:
        obj=decode(raw)
        if type(obj) is not dict or set(obj)!={"generation","mode","updated_ns","mode_since_ns","stable_samples","rearm_nonce"}:raise Denied()
        s=OwnerState(**obj)
        if not valid_generation(s.generation) or s.mode not in ("ALLOW","PAUSED","STOP"):raise Denied()
        if any(type(n) is not int or n<0 for n in (s.updated_ns,s.mode_since_ns,s.stable_samples)) or s.mode_since_ns>s.updated_ns or s.stable_samples>4:raise Denied()
        if s.mode=="ALLOW":
            if s.stable_samples!=4 or not valid_generation(s.rearm_nonce):raise Denied()
        elif s.rearm_nonce is not None:raise Denied()
        return s
    except (ValueError,TypeError,UnicodeError,KeyError):raise Denied()
def fresh(s,generation,now):
    return s.generation==generation and 0<=now-s.updated_ns<=AGE_NS

class Store:
    """Create only in owner control; gate itself never writes monitor state."""
    def __init__(self,directory,generation,clock=time.monotonic_ns):
        self.d=pathlib.Path(directory);private_dir(self.d)
        if not valid_generation(generation):raise Denied()
        self.generation=generation;self.clock=clock
    @classmethod
    def initialize(cls,directory,generation,clock=time.monotonic_ns):
        d=pathlib.Path(directory)
        if not valid_generation(generation):raise Denied()
        d.mkdir(mode=0o700,exist_ok=False)
        for name in ("state.lock","lease.lock"):
            fd=os.open(d/name,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600);os.close(fd)
        return cls(d,generation,clock)
    @contextlib.contextmanager
    def lock(self,name,exclusive):
        if name not in ("state.lock","lease.lock"):raise Denied()
        path=self.d/name
        try:fd=private_fd(path,os.O_RDWR if exclusive else os.O_RDONLY)
        except OSError:raise Denied()
        try:
            try:
                fcntl.flock(fd,(fcntl.LOCK_EX if exclusive else fcntl.LOCK_SH)|fcntl.LOCK_NB)
                # Fixed owner-only lock files must never be replaced during a run.
                a=os.fstat(fd);b=path.lstat()
                if (a.st_dev,a.st_ino)!=(b.st_dev,b.st_ino):raise Denied()
            except OSError:raise Denied()
            yield
        finally:os.close(fd)
    def read(self):
        s=parse_state(read_small(self.d/"owner-state.json",4096))
        if not fresh(s,self.generation,self.clock()):raise Denied()
        return s
    def publish(self,mode,stable_samples,*,owner_rearm=False):
        """Trusted owner process only, not an HTTP endpoint.

        Refresh ALLOW only within the same fresh rearm epoch. STOP is terminal
        for this generation. A new generation requires a separate directory.
        """
        if mode not in ("ALLOW","PAUSED","STOP") or type(stable_samples) is not int or not 0<=stable_samples<=4 or type(owner_rearm) is not bool:raise Denied()
        with self.lock("state.lock",True):
            path=self.d/"owner-state.json";now=self.clock()
            previous=None
            if os.path.lexists(path):
                previous=parse_state(read_small(path,4096))
                if previous.generation!=self.generation or previous.mode=="STOP" or previous.updated_ns>now:raise Denied()
            nonce=None
            since=now
            if mode=="ALLOW":
                if stable_samples!=4:raise Denied()
                if owner_rearm:
                    nonce=secrets.token_hex(16)
                elif previous is not None and previous.mode=="ALLOW" and fresh(previous,self.generation,now):
                    nonce=previous.rearm_nonce;since=previous.mode_since_ns
                else:raise Denied()
            else:
                if owner_rearm:raise Denied()
                if previous is not None and previous.mode==mode:since=previous.mode_since_ns
            s=OwnerState(self.generation,mode,now,since,stable_samples,nonce)
            raw=json.dumps(s.__dict__,separators=(",",":"),sort_keys=True).encode()
            fd,tmp=tempfile.mkstemp(dir=self.d,prefix=".state-")
            try:
                os.fchmod(fd,0o600)
                with os.fdopen(fd,"wb") as f:f.write(raw);f.flush();os.fsync(f.fileno())
                os.replace(tmp,path)
                dirfd=os.open(self.d,os.O_RDONLY|os.O_DIRECTORY)
                try:os.fsync(dirfd)
                finally:os.close(dirfd)
            finally:
                if os.path.exists(tmp):os.unlink(tmp)
            return s

def validate_body(raw):
    if type(raw) is not bytes or not 1<=len(raw)<=BODY_MAX:raise Denied(413)
    try:obj=decode(raw)
    except (ValueError,TypeError,UnicodeError):raise Denied(400)
    if type(obj) is not dict or set(obj)-{"model","messages","temperature","max_tokens","stream","chat_template_kwargs"} or not {"model","messages","max_tokens"}<=set(obj):raise Denied(400)
    if obj["model"]!=MODEL:raise Denied(404)
    if obj.get("stream",False) is not False:raise Denied(400)
    if type(obj["max_tokens"]) is not int or not 1<=obj["max_tokens"]<=512:raise Denied(400)
    if "temperature" in obj and (type(obj["temperature"]) not in (int,float) or not 0<=obj["temperature"]<=1):raise Denied(400)
    if "chat_template_kwargs" in obj and obj["chat_template_kwargs"]!={"reasoning_effort":"low"}:raise Denied(400)
    msgs=obj["messages"]
    if type(msgs) is not list or not 1<=len(msgs)<=16:raise Denied(400)
    size=0
    for m in msgs:
        if type(m) is not dict or set(m)!={"role","content"} or m["role"] not in ("system","user","assistant") or type(m["content"]) is not str:raise Denied(400)
        try:size+=len(m["content"].encode("utf-8"))
        except UnicodeError:raise Denied(400)
    if not 1<=size<=8192:raise Denied(400)
    return json.dumps(obj,separators=(",",":"),allow_nan=False).encode()

class FixedTransport:
    """Only exact local upstream; no arbitrary destination or redirect/retry."""
    def __init__(self,backend_key):
        self.key=backend_key;self.conn=None;self.response=None
    def start(self,body):
        self.conn=http.client.HTTPConnection(UPSTREAM_HOST,UPSTREAM_PORT,timeout=2)
        self.conn.request("POST","/v1/chat/completions",body=body,headers={"Authorization":"Bearer "+self.key.decode("ascii"),"Content-Type":"application/json","Connection":"close"})
    def headers(self):
        self.response=self.conn.getresponse()
        if self.response.status not in (200,400,401,404,413,429,503):raise Denied(502)
        if self.response.getheader("Content-Type","").split(";")[0].strip()!="application/json":raise Denied(502)
        return self.response.status
    def read(self):
        return self.response.read1(65536)
    def close(self):
        if self.conn is not None:self.conn.close()

class Gate:
    def __init__(self,store,edge_key,backend_key,transport_factory=FixedTransport):
        if not isinstance(edge_key,bytes) or not isinstance(backend_key,bytes) or len(edge_key)<32 or len(backend_key)<32 or hmac.compare_digest(edge_key,backend_key):raise Denied()
        self.store=store;self.edge_key=edge_key;self.backend_key=backend_key;self.transport_factory=transport_factory
    def execute(self,authorization,raw):
        if not isinstance(authorization,bytes) or not hmac.compare_digest(authorization,b"Bearer "+self.edge_key):raise Denied(401)
        body=validate_body(raw)
        # Cross-process lease lasts through the whole response, including
        # bounded drain, even if a second shim process is accidentally started.
        with self.store.lock("lease.lock",True):
            transport=None;deadline=self.store.clock()+OVERALL_NS;paused_deadline=None
            try:
                # Admission and upstream connect/send linearize while the owner
                # state lock is held; publication cannot race this narrow step.
                with self.store.lock("state.lock",False):
                    s=self.store.read()
                    if s.mode!="ALLOW":raise Denied()
                    transport=self.transport_factory(self.backend_key)
                    transport.start(body)
                def check():
                    nonlocal paused_deadline
                    now=self.store.clock()
                    if now>=deadline:raise Denied(504)
                    with self.store.lock("state.lock",False):state=self.store.read()
                    if state.mode=="STOP":raise Denied()
                    if state.mode=="PAUSED":
                        end=state.mode_since_ns+DRAIN_NS
                        paused_deadline=end if paused_deadline is None else min(paused_deadline,end)
                    if paused_deadline is not None and now>=paused_deadline:raise Denied()
                check();status=transport.headers();check()
                data=bytearray()
                while True:
                    check();chunk=transport.read();check()
                    if not chunk:break
                    data.extend(chunk)
                    if len(data)>RESPONSE_MAX:raise Denied(502)
                check()
                # Do not leak backend error bodies/credentials or internal details.
                return status,bytes(data) if status==200 else b'{"error":"Local inference unavailable or request denied"}'
            except Denied:raise
            except (TimeoutError,socket.timeout):raise Denied(504)
            except (OSError,http.client.HTTPException,ValueError):raise Denied(503)
            finally:
                if transport is not None:transport.close()

def read_key(path):
    raw=read_small(path,128).strip()
    if not 32<=len(raw)<=128 or any(x not in b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-" for x in raw):raise Denied()
    return raw

class Handler(BaseHTTPRequestHandler):
    server_version="NyraAdmissionProposal";sys_version=""
    def log_message(self,*args):pass
    def log_error(self,*args):pass
    def send_body(self,status,data):
        self.send_response(status);self.send_header("Content-Type","application/json");self.send_header("Cache-Control","no-store")
        self.send_header("Connection","close");self.send_header("Content-Length",str(len(data)));self.end_headers();self.close_connection=True
        try:self.wfile.write(data)
        except OSError:pass
    def do_POST(self):
        if self.path!="/v1/chat/completions":return self.send_body(404,b'{"error":"Not found"}')
        auth=self.headers.get_all("Authorization",[])
        if len(auth)!=1:return self.send_body(401,b'{"error":"Unauthorized"}')
        try:auth_bytes=auth[0].encode("ascii")
        except UnicodeError:return self.send_body(401,b'{"error":"Unauthorized"}')
        if not hmac.compare_digest(auth_bytes,b"Bearer "+self.server.gate.edge_key):return self.send_body(401,b'{"error":"Unauthorized"}')
        lengths=self.headers.get_all("Content-Length",[])
        if self.headers.get_all("Transfer-Encoding") or len(lengths)!=1 or not lengths[0].isascii() or not lengths[0].isdigit() or len(lengths[0])>8:return self.send_body(400,b'{"error":"Invalid body"}')
        n=int(lengths[0])
        if not 1<=n<=BODY_MAX:return self.send_body(413,b'{"error":"Body too large"}')
        if self.headers.get_content_type()!="application/json":return self.send_body(415,b'{"error":"Expected JSON"}')
        try:
            raw=self.rfile.read(n)
            if len(raw)!=n:raise Denied(400)
            status,data=self.server.gate.execute(auth_bytes,raw)
            self.send_body(status,data)
        except Denied as exc:self.send_body(exc.status,b'{"error":"Request denied or local inference unavailable"}')
        except (OSError,TimeoutError):self.send_body(503,b'{"error":"Local inference unavailable"}')
class Server(ThreadingHTTPServer):
    daemon_threads=True
    allow_reuse_address=False
    request_queue_size=8
    def __init__(self,*args,**kwargs):
        self.connections=threading.BoundedSemaphore(8)
        super().__init__(*args,**kwargs)
    def process_request(self,request,client_address):
        if not self.connections.acquire(blocking=False):
            self.shutdown_request(request);return
        try:super().process_request(request,client_address)
        except BaseException:
            self.connections.release();raise
    def process_request_thread(self,request,client_address):
        try:super().process_request_thread(request,client_address)
        finally:self.connections.release()
    def get_request(self):
        sock,addr=super().get_request();sock.settimeout(3);return sock,addr
    def handle_error(self,request,address):pass

def serve_proposal(directory,generation):
    """Explicit optional entry point; never called by current runtime."""
    store=Store(directory,generation)
    gate=Gate(store,read_key(store.d/"admission-edge-key.local"),read_key(store.d/"runtime-key.local"))
    with Server(("127.0.0.1",LISTEN_PORT),Handler) as server:
        server.gate=gate;server.serve_forever(poll_interval=.2)
