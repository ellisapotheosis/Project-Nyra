#!/usr/bin/env python3
"""Internal-only authenticated relay to a fixed local embedding Unix socket."""
import hmac,http.client,http.server,json,math,os,socket,stat,threading
from pathlib import Path
MODEL='nyra-embed-bge-mean-int8-v1';DIM=768;MAX_BODY=12288;MAX_REPLY=131072
SOCKET='/run/nyra-embedding/backend.sock'
def read_key(path):
 fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
 with os.fdopen(fd,'rb') as f:
  st=os.fstat(f.fileno());data=f.read(129)
  if not stat.S_ISREG(st.st_mode) or st.st_uid!=os.getuid() or stat.S_IMODE(st.st_mode)!=0o600 or not 32<=len(data)<=128 or any(x not in b'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-' for x in data):raise ValueError('Invalid owner-only key')
  return data

def decode(raw):
 def pairs(items):
  d={}
  for k,v in items:
   if k in d:raise ValueError('duplicate JSON field')
   d[k]=v
  return d
 def invalid(_):raise ValueError('nonfinite JSON')
 return json.loads(raw.decode('utf8','strict'),object_pairs_hook=pairs,parse_constant=invalid)
def request_body(x):
 if type(x) is not dict or set(x)-{'model','input','encoding_format'} or not {'model','input'}<=set(x):raise ValueError('fields')
 if x['model']!=MODEL:raise LookupError('model')
 if 'encoding_format' in x and x['encoding_format']!='float':raise ValueError('encoding')
 m=[x['input']] if type(x['input']) is str else x['input']
 if type(m) is not list or not 1<=len(m)<=4 or any(type(t) is not str or not t.strip() or len(t)>2048 for t in m) or sum(len(t.encode('utf8')) for t in m)>8192:raise ValueError('input bounds')
 return {'model':MODEL,'input':m,'encoding_format':'float'}
class UnixHTTPConnection(http.client.HTTPConnection):
 def __init__(self):super().__init__('localhost',timeout=10)
 def connect(self):
  s=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM);s.settimeout(self.timeout)
  try:s.connect(SOCKET)
  except BaseException:s.close();raise
  self.sock=s

def backend(path,key,body=None):
 if path not in ('/v1/models','/v1/embeddings'):raise ValueError('path')
 c=UnixHTTPConnection();headers={'Authorization':'Bearer '+key.decode('ascii'),'Content-Type':'application/json','Connection':'close'}
 try:
  c.request('GET' if body is None else 'POST',path,None if body is None else json.dumps(body,separators=(',',':'),ensure_ascii=False).encode('utf8'),headers);r=c.getresponse();raw=r.read(MAX_REPLY+1)
  if len(raw)>MAX_REPLY:raise ValueError('reply size')
  if r.status!=200:return r.status,None
  j=decode(raw)
  if path=='/v1/models':
   if type(j) is not dict or j.get('object')!='list' or [x.get('id') for x in j.get('data',[])]!=[MODEL]:raise ValueError('catalog')
   return 200,{'object':'list','data':[{'id':MODEL,'object':'model','created':0,'owned_by':'nyra-local'}]}
  data=j.get('data');usage=j.get('usage',{});count=len(body['input'])
  if j.get('object')!='list' or j.get('model')!=MODEL or type(data) is not list or len(data)!=count or type(usage.get('prompt_tokens')) is not int or type(usage.get('total_tokens')) is not int or not 1<=usage['prompt_tokens']<=count*512 or usage['total_tokens']!=usage['prompt_tokens']:raise ValueError('reply contract')
  rows=[]
  for i,x in enumerate(data):
   v=x.get('embedding')
   if x.get('object')!='embedding' or x.get('index')!=i or type(v) is not list or len(v)!=DIM or any(type(y) not in (int,float) or not math.isfinite(y) for y in v) or abs(math.fsum(y*y for y in v)-1)>1e-4:raise ValueError('vector contract')
   rows.append({'object':'embedding','index':i,'embedding':v})
  return 200,{'object':'list','model':MODEL,'data':rows,'usage':{'prompt_tokens':usage['prompt_tokens'],'total_tokens':usage['total_tokens']}}
 finally:c.close()
class Server(http.server.HTTPServer):
 allow_reuse_address=False
 read_deadline=5
 def process_request(self,conn,addr):
  def expire():
   try:conn.shutdown(socket.SHUT_RD)
   except OSError:pass
  timer=threading.Timer(self.read_deadline,expire);timer.start()
  try:super().process_request(conn,addr)
  finally:timer.cancel();timer.join()
 def handle_error(self,*args):pass
 def get_request(self):
  c,a=super().get_request();c.settimeout(5);return c,a
class Handler(http.server.BaseHTTPRequestHandler):
 server_version='NyraPrivateEmbeddingRelay';sys_version=''
 def log_message(self,*args):pass
 def log_error(self,*args):pass
 def send_json(self,status,j):
  raw=json.dumps(j,separators=(',',':'),allow_nan=False).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.send_header('Connection','close');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.close_connection=True
  try:self.wfile.write(raw)
  except (BrokenPipeError,ConnectionResetError):pass
 def denied(self,status):self.send_json(status,{'error':{'message':'Private embedding request denied or unavailable','type':'invalid_request_error'}})
 def authorized(self):
  values=self.headers.get_all('Authorization',[])
  try:return len(values)==1 and hmac.compare_digest(values[0].encode('ascii'),b'Bearer '+self.server.relay_key)
  except UnicodeError:return False
 def result(self,path,body=None):
  try:status,j=backend(path,self.server.backend_key,body)
  except (OSError,ValueError,TypeError,AttributeError,KeyError,http.client.HTTPException):return self.denied(503)
  if status!=200:return self.denied(status if status in (400,401,404,413,415) else 503)
  self.send_json(200,j)
 def do_GET(self):
  if not self.authorized():return self.denied(401)
  if self.path!='/v1/models':return self.denied(404)
  self.result(self.path)
 def do_POST(self):
  if not self.authorized():return self.denied(401)
  if self.path!='/v1/embeddings':return self.denied(404)
  if self.headers.get_all('Transfer-Encoding'):return self.denied(400)
  lengths=self.headers.get_all('Content-Length',[])
  if len(lengths)!=1 or not lengths[0].isascii() or not lengths[0].isdigit() or len(lengths[0])>8:return self.denied(400)
  n=int(lengths[0]);
  if not 1<=n<=MAX_BODY:return self.denied(413)
  if self.headers.get_content_type()!='application/json':return self.denied(415)
  try:
   raw=self.rfile.read(n)
   if len(raw)!=n:raise ValueError('body')
   body=request_body(decode(raw))
  except LookupError:return self.denied(404)
  except (ValueError,TypeError,UnicodeError,TimeoutError):return self.denied(400)
  self.result(self.path,body)
def main():
 relay=read_key('/run/nyra-embedding-auth/relay.key');back=read_key('/run/nyra-embedding-auth/backend.key')
 if hmac.compare_digest(relay,back):raise SystemExit('Independent keys required')
 with Server(('0.0.0.0',18081),Handler) as s:s.relay_key=relay;s.backend_key=back;s.serve_forever(poll_interval=.2)
if __name__=='__main__':main()
