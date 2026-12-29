#!/usr/bin/env python3
"""Optional loopback-only, offline CPU embedding server. No durable service state."""
import hmac
import json
import os
import pathlib
import socket
import stat
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from qualify_cpu import P, DIM, load_pipeline

MODEL="nyra-embed-bge-mean-int8-v1"
PORT=21437
MAX_BODY=12288
def read_key():
    fd=os.open(P/"embedding-key.local",os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    with os.fdopen(fd,"rb") as f:
        info=os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.getuid() or stat.S_IMODE(info.st_mode)!=0o600 or not 32<=info.st_size<=128:
            raise ValueError("Invalid owner-only key")
        key=f.read().strip()
        if not 32<=len(key)<=128 or any(x not in b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-" for x in key):
            raise ValueError("Invalid key format")
        return key
def decode_unique(raw):
    def pairs(items):
        result={}
        for key,val in items:
            if key in result:raise ValueError("Duplicate JSON key")
            result[key]=val
        return result
    def invalid(value):raise ValueError("Nonfinite JSON value")
    return json.loads(raw.decode("utf-8","strict"),object_pairs_hook=pairs,parse_constant=invalid)
def input_texts(obj):
    if type(obj) is not dict or set(obj)-{"model","input","encoding_format"} or not {"model","input"}<=set(obj):
        raise ValueError("Invalid request fields")
    if obj["model"]!=MODEL:raise LookupError("Unknown model")
    if "encoding_format" in obj and obj["encoding_format"]!="float":raise ValueError("Invalid encoding")
    texts=[obj["input"]] if type(obj["input"]) is str else obj["input"]
    if type(texts) is not list or not 1<=len(texts)<=4 or any(type(x) is not str or not x.strip() or len(x)>2048 for x in texts) or sum(len(x.encode("utf-8")) for x in texts)>8192:
        raise ValueError("Input bounds")
    return texts
class Server(HTTPServer):
    allow_reuse_address=False
    read_deadline=5
    def process_request(self,conn,addr):
        # One serial request; abort incomplete ingress even if bytes keep arriving.
        def expire():
            try:conn.shutdown(socket.SHUT_RD)
            except OSError:pass
        timer=threading.Timer(self.read_deadline,expire)
        timer.start()
        try:super().process_request(conn,addr)
        finally:timer.cancel();timer.join()
    def handle_error(self,request,client_address):pass
    def get_request(self):
        conn,addr=super().get_request();conn.settimeout(5);return conn,addr
class Handler(BaseHTTPRequestHandler):
    max_body=MAX_BODY
    server_version="NyraCPUEmbedding"
    sys_version=""
    def log_message(self,*args):pass
    def log_error(self,*args):pass
    def send_json(self,status,obj):
        data=json.dumps(obj,separators=(",",":"),allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type","application/json")
        self.send_header("Cache-Control","no-store")
        self.send_header("Connection","close")
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.close_connection=True
        try:self.wfile.write(data)
        except (BrokenPipeError,ConnectionResetError):pass
    def denied(self,status,message):
        self.send_json(status,{"error":{"message":message,"type":"invalid_request_error"}})
    def authorized(self):
        values=self.headers.get_all("Authorization",[])
        if len(values)!=1:return False
        try:return hmac.compare_digest(values[0].encode("ascii"),b"Bearer "+self.server.key)
        except UnicodeError:return False
    def do_GET(self):
        if not self.authorized():return self.denied(401,"Unauthorized")
        if self.path!="/v1/models":return self.denied(404,"Not found")
        self.send_json(200,{"object":"list","data":[{"id":MODEL,"object":"model","created":0,"owned_by":"nyra-local"}]})
    def do_POST(self):
        if not self.authorized():return self.denied(401,"Unauthorized")
        if self.path!="/v1/embeddings":return self.denied(404,"Not found")
        if self.headers.get_all("Transfer-Encoding"):return self.denied(400,"Invalid body framing")
        lengths=self.headers.get_all("Content-Length",[])
        if len(lengths)!=1 or not lengths[0].isascii() or not lengths[0].isdigit() or len(lengths[0])>8:
            return self.denied(400,"Invalid body length")
        n=int(lengths[0])
        if not 1<=n<=self.max_body:return self.denied(413,"Body exceeds limit")
        if self.headers.get_content_type()!="application/json":return self.denied(415,"Expected JSON")
        try:
            raw=self.rfile.read(n)
            if len(raw)!=n:raise ValueError("Incomplete body")
            texts=input_texts(decode_unique(raw))
        except LookupError:return self.denied(404,"Unknown model")
        except (ValueError,TypeError,UnicodeError,TimeoutError):return self.denied(400,"Invalid input")
        try:
            vectors,tokens=self.server.embed(texts)
            if vectors.shape!=(len(texts),DIM):raise RuntimeError("Unexpected vector shape")
            response={"object":"list","model":MODEL,"data":[{"object":"embedding","index":i,"embedding":row.tolist()} for i,row in enumerate(vectors)],"usage":{"prompt_tokens":tokens,"total_tokens":tokens}}
            return self.send_json(200,response)
        except ValueError:return self.denied(400,"Input or resource gate denied")
        except Exception:return self.denied(503,"Local embedding unavailable")
def main():
    if any(name!="lo" for _,name in socket.if_nameindex()):raise SystemExit("Isolated network namespace required")
    key=read_key()
    embed,_,_,_=load_pipeline()
    with Server(("127.0.0.1",PORT),Handler) as server:
        server.key=key;server.embed=embed
        server.serve_forever(poll_interval=0.2)
if __name__=="__main__":main()
