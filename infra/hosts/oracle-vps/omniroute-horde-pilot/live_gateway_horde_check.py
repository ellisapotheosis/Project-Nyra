import os,urllib.request,urllib.error,json,time,sys
MASTER=os.environ['LITELLM_MASTER_KEY'];BASE='http://127.0.0.1:4000';ALIAS='nyra-free-horde';KEY_ALIAS='nyra-public-horde-lease'
def call(path,key,body=None,method=None):
 req=urllib.request.Request(BASE+path,data=None if body is None else json.dumps(body,separators=(',',':')).encode(),headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'},method=method)
 try:
  with urllib.request.urlopen(req,timeout=155) as r:return r.status,json.load(r)
 except urllib.error.HTTPError as e:
  try:j=json.load(e)
  except Exception:j={}
  return e.code,j
contract={'key_alias':KEY_ALIAS,'models':[ALIAS],'allowed_routes':['/v1/chat/completions'],'max_parallel_requests':1,'rpm_limit':60 if sys.argv[1]=='negative' else 1,'object_permission':{'mcp_servers':['no-mcp-servers'],'mcp_tool_permissions':{},'agents':[],'agent_access_groups':[],'skills':[]}}
# high test-only rpm covers negative cases; owner production key contract remains 1 RPM.
s,j=call('/key/generate',MASTER,contract);assert s==200,'key generate denied';key=j['key'];assert key and key!=MASTER
body={'model':ALIAS,'messages':[{'role':'user','content':"Public synthetic pilot test: Classify 'the synthetic cache process cannot start' as infrastructure or billing. Reply with one word."}],'max_tokens':16,'stream':False}
try:
 if sys.argv[1]=='negative':
  tests=[('array',{**body,'model':[ALIAS]}),('paid',{**body,'model':'gpt-4o'}),('local',{**body,'model':'nyra-local'}),('provider',{**body,'provider':'paid'}),('api_base',{**body,'api_base':'https://example.invalid'}),('api_key',{**body,'api_key':'fake'}),('tools',{**body,'tools':[]}),('plugins',{**body,'plugins':[]}),('extra_body',{**body,'extra_body':{'provider':'other'}}),('stream',{**body,'stream':True}),('max_tokens',{**body,'max_tokens':257}),('model override',{**body,'custom_llm_provider':'openai'}),('client metadata',{**body,'metadata':{'arbitrary':'test'}}),('client litellm metadata',{**body,'litellm_metadata':{'arbitrary':'test'}}),('timeout override',{**body,'timeout':1})]
  statuses=[]
  for name,b in tests:
   s,_=call('/v1/chat/completions',key,b);statuses.append([name,s]);assert s in (400,401,403,404,422),name+' unexpected '+str(s)
  for path in ['/v1/responses','/v1/audio/speech','/key/generate','/mcp']:
   s,_=call(path,key,body);statuses.append([path,s]);assert s in (400,401,403,404,405,422),path+' unexpected '+str(s)
  s,_=call('/v1/chat/completions',MASTER,body);statuses.append(['admin',s]);assert s in (400,401,403),str(s)
  s,_=call('/v1/chat/completions','fake',body);statuses.append(['bad key',s]);assert s in (401,403),str(s)
  s,j=call('/v1/chat/completions',key,body);statuses.append(['absent broker',s]);msg=j.get('error',{}).get('message','');print(json.dumps({'statuses':statuses,'backend_closed': 'owner public lease unavailable' in msg.lower(),'error_type':j.get('error',{}).get('type')}));assert s in (500,502,503) and 'owner public lease unavailable' in msg.lower(),str(s)
  print(json.dumps({'negative_checks':statuses,'all_pass':True}))
 else:
  t=time.monotonic();s,j=call('/v1/chat/completions',key,body);content=j.get('choices',[{}])[0].get('message',{}).get('content','') if s==200 else '';print(json.dumps({'status':s,'expected':s==200 and content.strip().lower().rstrip('.')=='infrastructure','elapsed_seconds':round(time.monotonic()-t,3),'alias':j.get('model') if s==200 else None}));
finally:
 s,_=call('/key/delete',MASTER,{'keys':[key]});print('temporary key revoke',s)
