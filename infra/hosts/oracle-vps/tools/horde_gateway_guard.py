"""Internal-only backend; no external network or provider credential. Broker socket required."""
import http.server,hmac,json,socket,os,uuid,time
MODEL="aihorde/koboldcpp/Llama-3.2-3B-Instruct"
ALIAS="nyra-free-horde"
class Denied(Exception):pass
def request_body(x,model=MODEL):
 if type(x) is not dict or set(x)!={"model","messages","max_tokens","stream"} or x.get('model')!=model or x.get('stream') is not False:raise Denied('request keys')
 m=x.get('messages');n=x.get('max_tokens')
 if type(n) is not int or not 1<=n<=256 or not isinstance(m,list) or len(m)!=1 or type(m[0]) is not dict or set(m[0])!={'role','content'} or m[0].get('role')!='user' or type(m[0].get('content')) is not str or not 1<=len(m[0]['content'].encode())<=4096:raise Denied('request body')
 return {'model':MODEL,'messages':m,'max_tokens':n,'stream':False}
def backend_body(x):
 # Pinned LiteLLM/OpenAI SDK omits explicit stream:false on upstream requests.
 # Only this independently authenticated backend may normalize absence to false;
 # application-facing policy still requires explicit false, and the broker checks
 # the complete reconstructed body against the immutable owner lease.
 if type(x) is dict and set(x)=={'model','messages','max_tokens'}:x={**x,'stream':False}
 return request_body(x)
def forward(x,path='/run/nyra-horde-broker/task.sock'):
 b=backend_body(x);s=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM);s.settimeout(140)
 try:
  s.connect(path);s.sendall(json.dumps(b,separators=(',',':')).encode()+b'\n');r=s.makefile('rb').readline(17001)
  if len(r)>17000 or not r.endswith(b'\n'):raise Denied('reply size')
  j=json.loads(r)
  if set(j)!={'result'} or type(j['result']) is not str:raise Denied('broker unavailable')
  return {'id':'horde-'+uuid.uuid4().hex,'object':'chat.completion','created':int(time.time()),'model':MODEL,'choices':[{'index':0,'message':{'role':'assistant','content':j['result']},'finish_reason':'stop'}]}
 finally:s.close()
class Handler(http.server.BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def respond(self,code,body):
  raw=json.dumps(body).encode();self.send_response(code);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
 def do_POST(self):
  try:
   if self.path!='/v1/chat/completions' or not hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+os.environ['NYRA_HORDE_GUARD_KEY']):raise Denied('auth')
   if self.headers.get('Transfer-Encoding') or self.headers.get('Content-Type','').split(';')[0]!='application/json':raise Denied('headers')
   n=int(self.headers.get('Content-Length','0'))
   if not 1<=n<=8192:raise Denied('size')
   raw=self.rfile.read(n)
   def pairs(items):
    d={}
    for k,v in items:
     if k in d:raise Denied('duplicate')
     d[k]=v
    return d
   self.respond(200,forward(json.loads(raw,object_pairs_hook=pairs)))
  except (Denied,ValueError,OSError,KeyError):self.respond(503,{'error':'owner public lease unavailable'})
 def do_GET(self):self.respond(403,{'error':'denied'})
if __name__=='__main__':
 if not os.environ.get('NYRA_HORDE_GUARD_KEY'):raise SystemExit(1)
 http.server.ThreadingHTTPServer(('0.0.0.0',18080),Handler).serve_forever()
