#!/usr/bin/env python3
"""Bounded socket-only transport for the one synthetic OpenCode worker turn.

The host side has exactly one fixed destination: Oracle DEV loopback:14001.
The container side requires network:none and starts only a loopback HTTP relay.
No arbitrary CONNECT, forwarding authority, DNS, provider fallback or retries.
"""
from __future__ import annotations
import argparse
import hmac
import http.client
import http.server
import json
import os
from pathlib import Path
import socket
import socketserver
import stat
import struct
import threading
import time
import handoff
import worker_runner

PORT=14001
PATH="/v1/chat/completions"
MAX_BODY=64*1024
MAX_RESPONSE=2*1024*1024
WORKER_UID=10001
REQUEST_TIMEOUT=100
HOST_TIMEOUT=160
SYNTHETIC_SYSTEM=("You are a read-only synthetic Nyra review worker. Use only the embedded "
    "fixture; return the requested structured JSON findings. No tools, external "
    "resources, private data, or other tasks are authorized.")

def unique(pairs):
    result={}
    for k,v in pairs:
        if k in result: raise ValueError("duplicate")
        result[k]=v
    return result

def read_key(path):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    with os.fdopen(fd,"rb") as f:
        st=os.fstat(f.fileno())
        if not stat.S_ISREG(st.st_mode) or st.st_uid!=os.getuid() or st.st_mode&0o077 or st.st_size>512:
            raise ValueError("unsafe key file")
        k=f.read(513).decode("ascii").strip()
    if not k or len(k)>500 or any(c.isspace() for c in k):
        raise ValueError("bad key file")
    return k

def body_policy(raw,task):
    """Exact shape observed in pinned real CLI mock; reconstruct rather than merge."""
    d=json.loads(raw,object_pairs_hook=unique)
    if type(d) is not dict or d.keys()!={"model","messages","stream","stream_options","max_completion_tokens"}:
        raise ValueError("unexpected request fields")
    if d["model"]!="nyra-local" or d["stream"] is not True:
        raise ValueError("model/stream")
    if type(d["stream_options"]) is not dict or set(d["stream_options"])-{"include_usage"} or any(type(v) is not bool for v in d["stream_options"].values()):
        raise ValueError("stream options")
    if type(d["max_completion_tokens"]) is not int or not 1<=d["max_completion_tokens"]<=1024:
        raise ValueError("token ceiling")
    messages=d["messages"]
    if (type(messages) is not list or len(messages)!=2 or
        any(type(x) is not dict or set(x)!={"role","content"} or type(x["content"]) is not str for x in messages)
        or messages[0]["role"]!="system" or len(messages[0]["content"])>10000
        or messages[1]!={"role":"user","content":handoff.prompt(task)}):
        raise ValueError("not synthetic fixture")
    # The CLI's system envelope is untrusted; never forward its contents. Pin
    # both messages independently of any caller-supplied instructions.
    reviewed=[{"role":"system","content":SYNTHETIC_SYSTEM},
        {"role":"user","content":handoff.prompt(task)}]
    return json.dumps({"model":"nyra-local","messages":reviewed,"stream":True,
        "stream_options":{"include_usage":True},"max_tokens":min(1024,d["max_completion_tokens"]),
        "chat_template_kwargs":{"reasoning_effort":"low"}},separators=(",",":")).encode()

def bounded_request(handler):
    if handler.path!=PATH or handler.headers.get("Transfer-Encoding") is not None:
        raise ValueError("denied route")
    lengths=handler.headers.get_all("Content-Length",[])
    auth=handler.headers.get_all("Authorization",[])
    ct=handler.headers.get("Content-Type","").split(";")[0].lower()
    if len(lengths)!=1 or not lengths[0].isdigit() or not 1<=int(lengths[0])<=MAX_BODY or len(auth)!=1 or ct!="application/json":
        raise ValueError("denied headers")
    raw=handler.rfile.read(int(lengths[0]))
    if len(raw)!=int(lengths[0]):raise ValueError("incomplete body")
    return raw,auth[0]

class BaseHandler(http.server.BaseHTTPRequestHandler):
    protocol_version="HTTP/1.0"
    def log_message(self,*_): pass
    def reply(self,code,body=b'{"error":"denied"}',ctype="application/json"):
        self.send_response(code);self.send_header("Content-Type",ctype)
        self.send_header("Content-Length",str(len(body)));self.send_header("Cache-Control","no-store")
        self.end_headers();self.wfile.write(body)
    def do_GET(self): self.reply(403)
    def do_CONNECT(self): self.reply(403)
    def do_PUT(self): self.reply(403)
    def do_PATCH(self): self.reply(403)
    def do_DELETE(self): self.reply(403)

class DeadlineServer:
    """Synchronous single-request server with an absolute accepted-socket budget.

    Socket idle timeouts alone can be reset by trickled bytes. A separate timer
    cancels every tracked client/upstream socket at the earlier of the request
    and overall deadlines. Shutdown uses the same cancellation before reaping.
    """
    request_timeout=REQUEST_TIMEOUT
    def __init__(self,*args,**kwargs):
        self.deadline=time.monotonic()+HOST_TIMEOUT
        self._request_deadline=0
        self._lock=threading.Lock()
        self._active=set()
        self._expired=False
        self._closing=False
        super().__init__(*args,**kwargs)

    @staticmethod
    def _close(sock):
        try: sock.shutdown(socket.SHUT_RDWR)
        except OSError: pass
        finally: sock.close()

    def _cancel(self,closing=False):
        with self._lock:
            self._expired=True
            self._closing=self._closing or closing
            active=tuple(self._active)
        for sock in active:self._close(sock)

    def remaining(self,maximum):
        with self._lock:
            budget=min(maximum,self._request_deadline-time.monotonic())
            if self._expired or self._closing or budget<=0:
                raise TimeoutError("request deadline exceeded")
        return budget

    def track(self,sock):
        # Track before connecting, so cancellation also interrupts a pending
        # upstream connection rather than merely the accepted client socket.
        with self._lock:
            if not self._expired and not self._closing and time.monotonic()<self._request_deadline:
                self._active.add(sock)
                return
        self._close(sock)
        raise TimeoutError("request deadline exceeded")

    def process_request(self,request,client_address):
        with self._lock:
            now=time.monotonic()
            budget=min(self.request_timeout,self.deadline-now)
            if self._closing or budget<=0:
                self._close(request)
                return
            self._expired=False
            self._request_deadline=now+budget
            self._active={request}
        timer=threading.Timer(budget,self._cancel)
        timer.daemon=True
        timer.start()
        try:
            request.settimeout(budget)
            super().process_request(request,client_address)
        finally:
            timer.cancel()
            # Reap the timer before admitting another connection; an expired
            # timer must not be allowed to close the next request's sockets.
            timer.join()
            self._cancel()
            with self._lock:self._active.clear()

    def stop_and_reap(self,thread):
        self._cancel(closing=True)
        self.shutdown()
        thread.join(timeout=2)
        if thread.is_alive():raise TimeoutError("relay did not shut down")

    def handle_error(self,request,client_address):
        # Expected cancellations and malformed requests must not log private
        # request contents or tracebacks.
        pass

class UnixGate(DeadlineServer,socketserver.UnixStreamServer):
    def verify_request(self,request,address):
        _,uid,_=struct.unpack("3i",request.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,12))
        return uid==self.worker_uid

class GatewayConnection(http.client.HTTPConnection):
    def __init__(self,server):
        super().__init__("127.0.0.1",PORT,timeout=server.remaining(90))
        self.server=server
    def connect(self):
        self.sock=socket.socket(socket.AF_INET,socket.SOCK_STREAM)
        self.server.track(self.sock)
        self.sock.settimeout(self.server.remaining(90))
        self.sock.connect(("127.0.0.1",PORT))

class GateHandler(BaseHandler):
    def do_POST(self):
        server=self.server
        try:
            raw,auth=bounded_request(self)
            if not hmac.compare_digest(auth,"Bearer "+server.key):
                return self.reply(401)
            body=body_policy(raw,server.task)
        except (ValueError,TypeError,OSError,UnicodeError):
            return self.reply(403)
        if server.attempted:
            return self.reply(409)
        server.attempted=True
        server.audit_line("admitted")
        try:
            c=GatewayConnection(server)
            try:
                c.request("POST",PATH,body=body,headers={"Authorization":"Bearer "+server.key,"Content-Type":"application/json","Accept":"text/event-stream"})
                r=c.getresponse()
                if r.status!=200 or r.getheader("Content-Type","").split(";")[0].lower()!="text/event-stream":
                    server.audit_line("upstream_denied",r.status)
                    return self.reply(502)
                data=r.read(MAX_RESPONSE+1)
            finally:c.close()
            if len(data)>MAX_RESPONSE or not data.endswith(b"\n\n") or b"data: [DONE]" not in data:
                server.audit_line("upstream_invalid")
                return self.reply(502)
            server.audit_line("upstream_stream_complete",200,len(data))
            return self.reply(200,data,"text/event-stream")
        except (OSError,http.client.HTTPException,ValueError):
            server.audit_line("upstream_failed")
            return self.reply(502)

class UnixConnection(http.client.HTTPConnection):
    def __init__(self,path,server):
        super().__init__("localhost",timeout=server.remaining(95))
        self.path=str(path)
        self.server=server
    def connect(self):
        self.sock=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
        self.server.track(self.sock)
        self.sock.settimeout(self.server.remaining(95))
        self.sock.connect(self.path)

class LocalHandler(BaseHandler):
    def do_POST(self):
        try:
            raw,auth=bounded_request(self)
            body_policy(raw,self.server.task)
            c=UnixConnection(self.server.socket_path,self.server)
            try:
                c.request("POST",PATH,body=raw,headers={"Authorization":auth,"Content-Type":"application/json","Accept":"text/event-stream"})
                r=c.getresponse()
                data=r.read(MAX_RESPONSE+1)
                if len(data)>MAX_RESPONSE: return self.reply(502)
                return self.reply(r.status,data,r.getheader("Content-Type","application/json"))
            finally:c.close()
        except (OSError,http.client.HTTPException,ValueError,UnicodeError): return self.reply(502)

class LocalGate(DeadlineServer,socketserver.TCPServer):
    pass

def host(args):
    p=Path(args.socket)
    base=p.parent
    if base.resolve(strict=True)!=base or not base.is_dir() or base.stat().st_uid!=os.getuid() or base.stat().st_mode&0o077 or p.exists() or p.is_symlink():
        raise ValueError("socket directory must be new/private")
    handoff.manifest(args.task)
    audit=base/"attempt.ndjson"
    # Persist the lease before opening a network destination. No replay.
    handoff._write(audit,json.dumps({"task_id":args.task,"stage":"leased","attempts":0})+"\n")
    key=read_key(args.key_file)
    with UnixGate(str(p),GateHandler) as server:
        # Parent directory is 0700; SO_PEERCRED admits only the dedicated UID.
        os.chmod(p,0o666)
        server.worker_uid=WORKER_UID
        server.key=key
        server.task=args.task
        server.attempted=False
        def record(stage,status=None,size=None):
            with audit.open("a",encoding="utf-8") as f:
                f.write(json.dumps({"task_id":args.task,"stage":stage,
                    "attempts":int(server.attempted),"http_status":status,"response_bytes":size})+"\n")
        server.audit_line=record
        while time.monotonic()<server.deadline:
            server.timeout=min(1,max(0,server.deadline-time.monotonic()))
            server.handle_request()
    return 0

def container(args):
    worker_runner._check_linux_identity(WORKER_UID)
    if {name for _,name in socket.if_nameindex()}!={"lo"}:
        raise ValueError("unexpected network interface")
    # No routes involving additional interfaces, including IPv6.
    if any(line.split()[0]!="lo" for line in Path("/proc/net/route").read_text().splitlines()[1:] if line.split()):
        raise ValueError("unexpected IPv4 route")
    if any(line.split()[-1]!="lo" for line in Path("/proc/net/ipv6_route").read_text().splitlines() if line.split()):
        raise ValueError("unexpected IPv6 route")
    # Reject a writable container root even if launched with the wrong Docker flags.
    root_lines=[l.split() for l in Path("/proc/self/mountinfo").read_text().splitlines() if l.split()[4]=="/"]
    if len(root_lines)!=1 or "ro" not in root_lines[0][5].split(","):
        raise ValueError("container root must be read-only")
    key=read_key(args.key_file)
    os.environ.clear();os.environ["NYRA_LOCAL_WORKER_KEY"]=key
    with LocalGate(("127.0.0.1",PORT),LocalHandler) as server:
        server.task=args.task
        server.socket_path=Path(args.socket)
        t=threading.Thread(target=server.serve_forever,daemon=True);t.start()
        try:
            dest=Path("/work/trial")
            handoff.prepare(dest,args.task)
            report=worker_runner.run(dest,args.task,Path("/opt/nyra/opencode"),args.sha256,WORKER_UID,True)
            print(json.dumps(report,sort_keys=True))
            return int(report["status"]!="structured_findings_validated")
        finally:server.stop_and_reap(t)

def main():
    p=argparse.ArgumentParser()
    sub=p.add_subparsers(dest="mode",required=True)
    for name in ("host","container"):
        q=sub.add_parser(name);q.add_argument("task");q.add_argument("--socket",required=True);q.add_argument("--key-file",required=True)
        if name=="container":q.add_argument("--sha256",required=True)
    args=p.parse_args()
    try:return host(args) if args.mode=="host" else container(args)
    except (ValueError,OSError,TypeError,UnicodeError):
        print("Isolation or admission failed; no private values displayed.")
        return 1
if __name__=="__main__":raise SystemExit(main())
