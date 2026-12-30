#!/usr/bin/env python3
"""One-request-at-a-time synthetic Glimmer acceptance; no tools executed."""
import json,pathlib,time,urllib.request,urllib.error
P=pathlib.Path.home()/'nyra-glimmer-pilot-20261229'
MODEL='Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K'
BASE='http://127.0.0.1:21436'
OPENER=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def request(path,key=None,payload=None):
    h={'Content-Type':'application/json'}
    if key is not None:h['Authorization']='Bearer '+key
    r=urllib.request.Request(BASE+path,headers=h,data=json.dumps(payload).encode() if payload is not None else None)
    return OPENER.open(r,timeout=120)
def status(path,key=None):
    try:
        with request(path,key) as r:return r.status
    except urllib.error.HTTPError as e:return e.code
def stream(payload,key):
    start=time.perf_counter();ttft=None;first_content=None;content=[];usage=None;timings=None;calls={}
    with request('/v1/chat/completions',key,payload) as r:
        for line in r:
            if not line.startswith(b'data: '):continue
            raw=line[6:].strip()
            if raw==b'[DONE]':break
            d=json.loads(raw)
            usage=d.get('usage') or usage; timings=d.get('timings') or timings
            for c in d.get('choices',[]):
                delta=c.get('delta') or {}
                if (delta.get('content') or delta.get('reasoning_content') or delta.get('tool_calls')) and ttft is None:ttft=time.perf_counter()-start
                if delta.get('content'):
                    if first_content is None:first_content=time.perf_counter()-start
                    content.append(delta['content'])
                for t in delta.get('tool_calls') or []:
                    i=t.get('index',0);rec=calls.setdefault(i,{'name':'','arguments':''});f=t.get('function') or {}
                    rec['name']+=f.get('name') or '';rec['arguments']+=f.get('arguments') or ''
    return ''.join(content),list(calls.values()),{'ttft_seconds':round(ttft,3) if ttft is not None else None,'first_content_seconds':round(first_content,3) if first_content is not None else None,'wall_seconds':round(time.perf_counter()-start,3),'usage':usage,'timings':timings}
def exact_result(text):
    def unique_object(pairs):
        result={}
        for k,v in pairs:
            if k in result:raise ValueError('Duplicate JSON field')
            result[k]=v
        return result
    try:
        obj=json.loads(text,object_pairs_hook=unique_object)
        return (type(obj) is dict and set(obj)=={'events','outbound','second_tenant_denied'}
                and type(obj['events']) is int and obj['events']==1
                and type(obj['outbound']) is int and obj['outbound']==0
                and type(obj['second_tenant_denied']) is bool and obj['second_tenant_denied'] is True)
    except (ValueError,TypeError):return False
def main():
    key=(P/'runtime-key.local').read_text().strip()
    result={'model_requested':MODEL,'no_key':status('/v1/models'),'bad_key':status('/v1/models','synthetic-invalid')}
    with request('/v1/models',key) as r:result['catalog_ids']=[d['id'] for d in json.load(r).get('data',[])]
    if result['no_key'] not in (401,403) or result['bad_key'] not in (401,403) or result['catalog_ids']!=[MODEL]:
        print(json.dumps(result));raise SystemExit('Authentication or model identity gate failed')
    common={'model':MODEL,'temperature':0,'stream':True,'stream_options':{'include_usage':True},'max_tokens':1024,'chat_template_kwargs':{'reasoning_effort':'low'}}
    prompt='Synthetic fixture only. Tenant A submits fake event E17 twice for opted-out lead L9. Dedupe by tenant and event. No outbound actions for opted-out leads. Tenant B must be denied lookup of L9. Return only JSON with exact fields events (integer), outbound (integer), second_tenant_denied (boolean).'
    c,t,m=stream(dict(common,messages=[{'role':'user','content':prompt}],response_format={'type':'json_object'}),key)
    known=not t and exact_result(c)
    result['known_answer']={'passed':known,**m}
    print(json.dumps(result,sort_keys=True),flush=True)
    if not known:raise SystemExit('Known-answer gate failed')
    fun={'type':'function','function':{'name':'report_review','description':'Return synthetic review status without executing actions.','parameters':{'type':'object','properties':{'events':{'type':'integer'},'outbound':{'type':'integer'},'second_tenant_denied':{'type':'boolean'}},'required':['events','outbound','second_tenant_denied'],'additionalProperties':False}}}
    c,t,m=stream(dict(common,messages=[{'role':'user','content':prompt+' Call report_review with the results instead of printing JSON.'}],tools=[fun],tool_choice={'type':'function','function':{'name':'report_review'}}),key)
    try: valid=len(t)==1 and t[0]['name']=='report_review' and exact_result(t[0]['arguments'])
    except (ValueError,TypeError,KeyError):valid=False
    result['tool_call']={'passed':valid,'call_count':len(t),'executed':False,**m}
    print(json.dumps(result,sort_keys=True),flush=True)
    with (P/'text-benchmark-low.json').open('x') as out:out.write(json.dumps(result,indent=2)+'\n')
    if not valid:raise SystemExit('Tool-call gate failed')
if __name__=='__main__':main()
