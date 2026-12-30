import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createGuard,BODY,MODEL} from './omni-fixture-guard.mjs';
import {MAX_REQUEST_BYTES,wireBody} from './horde-request-contract.mjs';
async function run(fn,{failure=false,approvedBody=BODY}={}) {
 const calls=[];
 const server=http.createServer(createGuard({ingressKey:'fake-ingress',routerKey:'fake-router',approvedBody,fetcher:async(...args)=>{calls.push(args);if(failure)throw Error('offline');return new Response(JSON.stringify({choices:[{message:{content:'infrastructure'}}]}))}}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const send=(body=BODY,opts={})=>fetch(base+(opts.path||'/v1/chat/completions'),{method:'POST',headers:{Authorization:'Bearer '+(opts.key||'fake-ingress'),'Content-Type':'application/json'},body:typeof body==='string'?body:JSON.stringify(body)});
 try{await fn(send,calls)}finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
}
test('all overrides denied before router',()=>run(async(send,calls)=>{
 for(const [k,v] of [['model','auto'],['models',[MODEL,'paid']],['provider',{}],['api_base','https://example.invalid'],['api_key','fake'],['tools',[]],['extra_body',{}],['plugins',[]],['fallbacks',[]],['messages',[{role:'user',content:'private'}]]])assert.equal((await send({...BODY,[k]:v})).status,403);
 assert.equal(calls.length,0);
}));
test('duplicate field and noncanonical denied',()=>run(async(send,calls)=>{
 assert.equal((await send(JSON.stringify(BODY).replace('"model":','"model":"paid","model":'))).status,403);
 assert.equal(calls.length,0);
}));
test('wrong key and management path denied',()=>run(async(send,calls)=>{
 assert.equal((await send(BODY,{key:'wrong'})).status,401);
 assert.equal((await send(BODY,{path:'/api/keys'})).status,403);assert.equal(calls.length,0);
}));
test('one exact fixture and no replay',()=>run(async(send,calls)=>{
 assert.equal((await send()).status,200);assert.equal((await send()).status,429);assert.equal(calls.length,1);
 assert.equal(calls[0][0],'http://127.0.0.1:20128/v1/chat/completions');
 assert.equal(calls[0][1].body,JSON.stringify(BODY));
 assert.equal(calls[0][1].redirect,'error');
}));
test('upstream failure no fallback',()=>run(async(send,calls)=>{
 assert.equal((await send()).status,503);assert.equal((await send()).status,429);assert.equal(calls.length,1);
},{failure:true}));

function maxBody(prefix){const body={...BODY,messages:[{role:'user',content:prefix}]};body.messages[0].content+='a'.repeat(MAX_REQUEST_BYTES-Buffer.byteLength(wireBody(body)));return body}
for(const prefix of ['ascii','"\\\n🙂é'.repeat(20),'\x00'.repeat(100)]){
 test('exact serialized max accepted, escaped oversize denied before forwarding '+prefix.length,()=>{const body=maxBody(prefix);return run(async(send,calls)=>{
  assert.equal(Buffer.byteLength(wireBody(body)),MAX_REQUEST_BYTES);const over={...body,messages:[{role:'user',content:body.messages[0].content+'a'}]};assert.throws(()=>wireBody(over));assert.equal((await send(over)).status,403);assert.equal(calls.length,0);assert.equal((await send(body)).status,200);assert.equal(calls.length,1);assert.equal(Buffer.byteLength(calls[0][1].body),MAX_REQUEST_BYTES);
 },{approvedBody:body})});
}
test('split multibyte request is decoded once, without lossy chunk conversion',async()=>{
 const approvedBody=maxBody('🙂');const raw=Buffer.from(wireBody(approvedBody));const split=raw.indexOf(Buffer.from('🙂'))+2;let calls=0;
 const server=http.createServer(createGuard({ingressKey:'fake-ingress',routerKey:'fake-router',approvedBody,fetcher:async()=>{calls++;return new Response(JSON.stringify({choices:[{message:{content:'ok'}}]}))}}));await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const status=await new Promise((resolve,reject)=>{const req=http.request({host:'127.0.0.1',port:server.address().port,path:'/v1/chat/completions',method:'POST',headers:{Authorization:'Bearer fake-ingress','Content-Type':'application/json','Content-Length':raw.length}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode))});req.on('error',reject);req.write(raw.subarray(0,split));setTimeout(()=>req.end(raw.subarray(split)),10)});assert.equal(status,200);assert.equal(calls,1)}finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
