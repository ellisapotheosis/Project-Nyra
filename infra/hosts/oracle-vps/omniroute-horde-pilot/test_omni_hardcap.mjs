import test from 'node:test';import assert from 'node:assert/strict';import net from 'node:net';import {createPermit,createRelay} from './omni-hardcap.mjs';
const good='CONNECT oai.aihorde.net:443 HTTP/1.1\r\nHost: oai.aihorde.net\r\n\r\n';
const bad='CONNECT another.example:443 HTTP/1.1\r\nHost: another.example\r\n\r\n';
test('permit one exact destination inside active forward only',()=>{const p=createPermit();assert.equal(p.admit(good),false);p.start();assert.equal(p.admit(bad),false);assert.equal(p.admit(good),true);assert.equal(p.admit(good),false);p.end();p.start();assert.equal(p.admit(good),false);assert.deepEqual(p.counts,{admitted:1,deniedInactive:1,deniedAuthority:1,deniedConsumed:2});});
test('real local relay opens exactly one upstream socket under retry',async()=>{
 let connections=0;const mock=net.createServer(s=>{connections++;s.once('data',data=>{assert.equal(data.toString(),good);s.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n')})});
 await new Promise(r=>mock.listen(0,'127.0.0.1',r));const p=createPermit();const relay=createRelay({permit:p,connect:()=>net.connect(mock.address().port,'127.0.0.1')});await new Promise(r=>relay.listen(0,'127.0.0.1',r));
 function call(raw){return new Promise((resolve,reject)=>{const s=net.connect(relay.address().port,'127.0.0.1',()=>s.write(raw));let out='';s.on('data',d=>out+=d);s.on('close',()=>resolve(out));s.on('error',reject)})}
 try{await call(good);assert.equal(connections,0);p.start();await call(bad);assert.equal(connections,0);await call(good);await call(good);assert.equal(connections,1);assert.equal(p.counts.admitted,1);assert.equal(p.counts.deniedConsumed,1)}finally{relay.close();mock.close()}
});
