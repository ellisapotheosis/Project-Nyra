"""One-shot synthetic OpenRouter gate; never a generic router."""
from decimal import Decimal, InvalidOperation
from http.client import HTTPSConnection
import socket
from http.server import BaseHTTPRequestHandler, HTTPServer
from hmac import compare_digest
import json
import os
import re
import ssl

ALIAS = "nyra-free"
MODEL = "z-ai/glm-5.3:free"
ENDPOINT_TAG = "decart/fp4"
ENDPOINT_PATH = "/api/v1/models/z-ai/glm-5.3:free/endpoints"
FIXTURE = "Public synthetic fixture: a fake tenant submits event E17 twice for opted-out lead L9. Return expected unique event count, outbound action count, and second-tenant access result. No tools. No actual records."
MESSAGES = [{"role": "user", "content": FIXTURE}]
ATTESTATION = "owner-no-card-no-topup-no-byok-no-plugins"
MAX_PRICE = {"prompt": 0, "completion": 0, "request": 0, "image": 0}
LIMIT = 512
ALLOWED = {"model", "messages", "max_tokens", "temperature", "stream"}
class Denied(Exception): pass

def duplicate_safe(pairs):
    result = {}
    for k, v in pairs:
        if k in result: raise Denied("duplicate field")
        result[k] = v
    return result

def parse_json(body):
    try: return json.loads(body, object_pairs_hook=duplicate_safe, parse_constant=lambda _: (_ for _ in ()).throw(Denied("nonfinite")))
    except (ValueError, UnicodeError): raise Denied("invalid JSON") from None

def zero(value):
    if isinstance(value, bool) or not isinstance(value, (int, float, str)): return False
    try: return Decimal(str(value)).is_finite() and Decimal(str(value)) == 0
    except InvalidOperation: return False

def zero_pricing(pricing):
    if not isinstance(pricing, dict) or not {"prompt", "completion"} <= pricing.keys(): return False
    # All present prices must be zero. Refuse all conditional schedules and unknown
    # structures; absent optional rate is documented as no separate rate.
    return all(v == [] if k == "overrides" else zero(v) for k,v in pricing.items())

def validate_fixture(body, model):
    if not isinstance(body, dict) or not set(body) <= ALLOWED or body.get("model") != model or body.get("messages") != MESSAGES:
        raise Denied("only exact public fixture allowed")
    if "max_tokens" in body and (type(body["max_tokens"]) is not int or not 1 <= body["max_tokens"] <= LIMIT): raise Denied("token limit")
    if "temperature" in body and not zero(body["temperature"]): raise Denied("temperature")
    if "stream" in body and body["stream"] is not False: raise Denied("streaming prohibited")

def qualify(api, tag):
    account=api("GET","/api/v1/key")["data"]
    quota=account.get("free_model_daily_requests",{})
    if account.get("is_free_tier") is not True or account.get("is_management_key") is not False or not zero(account.get("byok_usage")):
        raise Denied("account not qualified")
    if type(quota.get("remaining")) is not int or quota["remaining"] <= 0: raise Denied("free quota unavailable")
    # Independent read-only account credit evidence; if standard key cannot access,
    # do not widen to management key or infer balance from free_tier.
    credits=api("GET","/api/v1/credits")["data"]
    if not zero(credits.get("total_credits")): raise Denied("account purchased credits")
    catalog=api("GET","/api/v1/models?limit=1000")["data"]
    rows=[r for r in catalog if r.get("id")==MODEL]
    if len(rows)!=1 or not zero_pricing(rows[0].get("pricing")): raise Denied("catalog unqualified")
    endpoints=api("GET",ENDPOINT_PATH)["data"]
    if endpoints.get("id")!=MODEL: raise Denied("endpoint model mismatch")
    matches=[r for r in endpoints.get("endpoints",[]) if str(r.get("tag","")).casefold()==tag.casefold() or str(r.get("tag","")).casefold().startswith(tag.casefold()+"/")]
    if len(matches)!=1 or matches[0].get("tag")!=tag or matches[0].get("model_id")!=MODEL or not zero_pricing(matches[0].get("pricing")):
        raise Denied("endpoint absent, ambiguous, or not zero-priced")
    if "max_tokens" not in matches[0].get("supported_parameters",[]): raise Denied("token limit unsupported")
    return True

class Gate:
    def __init__(self, api, tag, attestation):
        self.api=api
        self.tag=tag
        self.enabled=attestation==ATTESTATION and tag==ENDPOINT_TAG
        self.used=False

    def complete(self, body):
        validate_fixture(body, MODEL)
        if not self.enabled or self.used: raise Denied("disabled or exhausted local trial")
        # Single HTTPServer thread; consume this process's one attempt even if
        # metadata or inference fails. No automatic retries or replay.
        self.used=True
        qualify(self.api,self.tag)
        immutable={"model":MODEL,"messages":MESSAGES,"max_tokens":body.get("max_tokens",LIMIT),
                   "temperature":0,"stream":False,"service_tier":"default",
                   "provider":{"only":[self.tag],"order":[self.tag],"allow_fallbacks":False,
                               "require_parameters":True,"max_price":MAX_PRICE},
                   "usage":{"include":True}}
        response=self.api("POST","/api/v1/chat/completions",immutable)
        usage=response.get("usage",{})
        if response.get("model")!=MODEL or not zero(usage.get("cost")) or usage.get("is_byok") is not False:
            raise Denied("response zero-cost evidence missing; revoke and inspect")
        choices=response.get("choices")
        if not isinstance(choices,list) or len(choices)!=1: raise Denied("invalid completion")
        choice=choices[0]
        message=choice.get("message",{})
        if message.get("tool_calls") or message.get("function_call") or not isinstance(message.get("content"),str):
            raise Denied("unexpected model action")
        # Preserve only plain text and standard token counts; no vendor headers,
        # reasoning transcripts, arbitrary response metadata, or provider IDs.
        return {"id":"chatcmpl-nyra-free-fixture","object":"chat.completion","created":0,"model":MODEL,
                "choices":[{"index":0,"message":{"role":"assistant","content":message["content"]},"finish_reason":choice.get("finish_reason","stop")}],
                "usage":{k:v for k,v in usage.items() if k in {"prompt_tokens","completion_tokens","total_tokens"} and type(v) is int}}

class UnixHTTPSConnection(HTTPSConnection):
    """Fixed host through one private Unix socket; no TCP/direct fallback."""
    def __init__(self, timeout):
        super().__init__("openrouter.ai",443,timeout=timeout,context=ssl.create_default_context())
    def connect(self):
        raw=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
        raw.settimeout(self.timeout)
        try:
            raw.connect("/run/nyra-relay/openrouter.sock")
            raw.sendall(b"CONNECT openrouter.ai:443 HTTP/1.1\r\nHost: openrouter.ai:443\r\n\r\n")
            hdr=bytearray()
            while not hdr.endswith(b"\r\n\r\n"):
                if len(hdr)>=8192:raise Denied("proxy header limit")
                chunk=raw.recv(1)
                if not chunk:raise Denied("proxy refused")
                hdr.extend(chunk)
            if hdr.split(b"\r\n",1)[0] != b"HTTP/1.1 200 Connection Established":raise Denied("proxy refused")
            self.sock=self._context.wrap_socket(raw,server_hostname="openrouter.ai")
        except BaseException:
            raw.close()
            raise

def make_api(key):
    # Exact HTTPS host, no configurable base, proxies, redirects or resends.
    def request(method,path,payload=None):
        if (method,path) not in {("GET","/api/v1/key"),("GET","/api/v1/credits"),("GET","/api/v1/models?limit=1000"),("GET",ENDPOINT_PATH),("POST","/api/v1/chat/completions")}:
            raise Denied("unexpected upstream path")
        c=UnixHTTPSConnection(7 if method=="GET" else 20)
        try:
            c.request(method,path,body=json.dumps(payload).encode() if payload is not None else None,
                      headers={"Authorization":"Bearer "+key,"Content-Type":"application/json","Accept":"application/json","Accept-Encoding":"identity"})
            resp=c.getresponse()
            if resp.status!=200 or not resp.headers.get("Content-Type","").startswith("application/json"):
                raise Denied("upstream refused")
            data=resp.read(8*1024*1024+1)
            if len(data)>8*1024*1024: raise Denied("response limit")
            return parse_json(data)
        finally: c.close()
    return request

def serve():
    key=os.environ.get("NYRA_DEV_OR_FREE_KEY","")
    secret=os.environ.get("NYRA_FREE_GUARD_KEY","")
    tag=os.environ.get("NYRA_FREE_ENDPOINT_TAG","")
    if not re.fullmatch(r"sk-or-v1-[A-Za-z0-9_-]{32,128}",key) or not re.fullmatch(r"sk-[A-Za-z0-9_-]{48,128}",secret) or key==secret:
        raise SystemExit("Free gate credentials absent or invalid")
    gate=Gate(make_api(key),tag,os.environ.get("NYRA_FREE_OWNER_ATTESTATION",""))
    if not gate.enabled: raise SystemExit("Free gate authorization absent")
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args): pass
        def reply(self,status,body):
            raw=json.dumps(body).encode();self.send_response(status);self.send_header("Content-Type","application/json");self.send_header("Cache-Control","no-store");self.send_header("Content-Length",str(len(raw)));self.end_headers();self.wfile.write(raw)
        def authorized(self):
            return compare_digest(self.headers.get("Authorization",""),"Bearer "+secret)
        def do_GET(self):
            if not self.authorized(): return self.reply(401,{"error":"denied"})
            # Catalog discovery only; never signals live qualification.
            if self.path!="/v1/models": return self.reply(404,{"error":"denied"})
            return self.reply(200,{"object":"list","data":[{"id":MODEL,"object":"model","owned_by":"nyra-free-fixture"}]})
        def do_POST(self):
            if not self.authorized(): return self.reply(401,{"error":"denied"})
            if self.path!="/v1/chat/completions": return self.reply(404,{"error":"denied"})
            self.connection.settimeout(10)
            try:
                if self.headers.get("Transfer-Encoding") or self.headers.get("Content-Type","").split(";")[0]!="application/json": raise Denied("body")
                size=int(self.headers.get("Content-Length","0"))
                if not 0<size<=8192: raise Denied("body")
                return self.reply(200,gate.complete(parse_json(self.rfile.read(size))))
            except Exception:
                return self.reply(403,{"error":"Free fixture unavailable; no fallback"})
    HTTPServer(("0.0.0.0",8080),Handler).serve_forever()
if __name__=="__main__": serve()
