import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createGuard,BODY,MODEL} from './omni-fixture-guard.mjs';
async function run(fn,{failure=false}={}) {
 const calls=[];
 const server=http.createServer(createGuard({ingressKey:'fake-ingress',routerKey:'fake-router',fetcher:async(...args)=>{calls.push(args);if(failure)throw Error('offline');return new Response(JSON.stringify({choices:[{message:{content:'infrastructure'}}]}))}}));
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
