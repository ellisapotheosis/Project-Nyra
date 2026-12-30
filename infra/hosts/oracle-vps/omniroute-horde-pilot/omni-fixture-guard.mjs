import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {MODEL,MAX_REQUEST_BYTES,requestBody,wireBody} from './horde-request-contract.mjs';
export {MODEL};
export const FIXTURE="Public synthetic triage: Classify the non-customer sentence 'the test printer is offline' as infrastructure or billing. Reply with one word.";
export const BODY={model:MODEL,messages:[{role:'user',content:FIXTURE}],max_tokens:16,stream:false};
function exact(value,approved=BODY) {
  if(!value||Array.isArray(value)||typeof value!=='object'||Object.keys(value).sort().join(',')!==Object.keys(approved).sort().join(','))return false;
  return value.model===MODEL&&value.stream===false&&value.max_tokens===approved.max_tokens&&Array.isArray(value.messages)&&value.messages.length===1&&
    Object.keys(value.messages[0]||{}).sort().join(',')==='content,role'&&value.messages[0].role==='user'&&value.messages[0].content===approved.messages[0].content;
}
export function createGuard({ingressKey,routerKey,fetcher=fetch,approvedBody=BODY,expiresAt=Number.MAX_SAFE_INTEGER,onForwardStart=()=>{},onForwardEnd=()=>{}}) {
  if(!ingressKey||!routerKey||ingressKey===routerKey)throw Error('independent keys required');
  const approved=wireBody(approvedBody);
  approvedBody=requestBody(approvedBody);
  let used=false;
  const fixedAuth=Buffer.from('Bearer '+ingressKey);
  return async(req,res)=>{
    const respond=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value))};
    const provided=Buffer.from(String(req.headers.authorization||''));
    if(provided.length!==fixedAuth.length||!timingSafeEqual(provided,fixedAuth))return respond(401,{error:'denied'});
    if(req.method!=='POST'||req.url!=='/v1/chat/completions')return respond(403,{error:'denied'});
    let forwarding=false;
    try{
      if(req.headers['transfer-encoding']||req.headers['content-type']!=='application/json')return respond(403,{error:'denied'});
      const length=Number(req.headers['content-length']);if(!Number.isInteger(length)||length<1||length>MAX_REQUEST_BYTES)return respond(403,{error:'denied'});
      const chunks=[];let bytes=0;for await(const chunk of req){bytes+=chunk.length;if(bytes>MAX_REQUEST_BYTES)return respond(403,{error:'denied'});chunks.push(chunk)}
      if(bytes!==length)return respond(403,{error:'denied'});const raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
      if(!exact(JSON.parse(raw),approvedBody))return respond(403,{error:'denied'});
      // Reconstruct fixed request; user extras/duplicate keys cannot enter router
      // even if a JSON parser collapses them. Canonical JSON check for duplicates.
      if(raw!==approved)return respond(403,{error:'noncanonical fixture request'});
      if(used||Date.now()>=expiresAt)return respond(429,{error:'trial exhausted'});
      used=true;
      forwarding=true;onForwardStart();
      const r=await fetcher('http://127.0.0.1:20128/v1/chat/completions',{method:'POST',redirect:'error',headers:{'Authorization':'Bearer '+routerKey,'Content-Type':'application/json'},body:approved,signal:AbortSignal.timeout(125000)});
      if(!r.ok)return respond(503,{error:'free lane unavailable'});
      const j=await r.json();const message=j?.choices?.[0]?.message;
      if(j?.choices?.length!==1||message?.tool_calls||typeof message?.content!=='string')return respond(502,{error:'invalid result'});
      return respond(200,{model:MODEL,result:message.content});
    }catch{return respond(503,{error:'free lane unavailable'})}finally{if(forwarding)onForwardEnd()}
  }
}
if(process.env.NYRA_INGRESS_LISTEN==='1'){
 const server=http.createServer(createGuard({ingressKey:process.env.NYRA_OMNI_INGRESS_KEY,routerKey:process.env.NYRA_OMNI_ROUTER_KEY}));
 server.listen(3130,'127.0.0.1');
}
