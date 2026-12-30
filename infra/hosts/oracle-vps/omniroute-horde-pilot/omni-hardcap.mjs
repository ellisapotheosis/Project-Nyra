import net from 'node:net';
import http from 'node:http';
import fs from 'node:fs';
import {createGuard} from './omni-fixture-guard.mjs';
export function createPermit(){
 let active=false,consumed=false;
 const counts={admitted:0,deniedInactive:0,deniedAuthority:0,deniedConsumed:0};
 return {counts,start(){active=true},end(){active=false},admit(raw){
  if(!active){counts.deniedInactive++;return false}
  if(!/^CONNECT oai\.aihorde\.net:443 HTTP\/1\.[01]\r\n/i.test(raw)){counts.deniedAuthority++;return false}
  if(consumed){counts.deniedConsumed++;return false}
  consumed=true;counts.admitted++;return true;
 }}
}
export function createRelay({permit,socketPath,connect=()=>net.connect({path:socketPath})}){
 return net.createServer(client=>{
  let buffer=Buffer.alloc(0);
  const deny=()=>{client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')};
  client.setTimeout(5000,()=>client.destroy());client.on('error',()=>client.destroy());
  function read(chunk){
   buffer=Buffer.concat([buffer,chunk]);if(buffer.length>16384){client.removeListener('data',read);deny();return}
   const end=buffer.indexOf('\r\n\r\n');if(end<0)return;
   client.removeListener('data',read);
   // Do not admit pipelined data before the host CONNECT reply.
   if(end+4!==buffer.length||!permit.admit(buffer.toString('latin1'))){deny();return}
   const upstream=connect();client.setTimeout(125000,()=>client.destroy());
   client.on('close',()=>upstream.destroy());upstream.on('error',()=>client.destroy());upstream.on('close',()=>client.destroy());
   upstream.once('connect',()=>{upstream.write(buffer);client.pipe(upstream);upstream.pipe(client)});
  }
  client.on('data',read);
 });
}
if(process.env.NYRA_HARDCAP_LISTEN==='1'){
 const path=process.env.NYRA_RELAY_SOCKET;
 if(path!=='/run/nyra-relay/aihorde.sock')process.exit(1);
 const permit=createPermit();
 createRelay({permit,socketPath:path}).listen(3128,'127.0.0.1');
 const lease=process.env.NYRA_HORDE_LEASE_FILE==='/dev/shm/nyra-approved-lease.json'?JSON.parse(fs.readFileSync('/dev/shm/nyra-approved-lease.json','utf8')):null;
 const approvedBody=lease?{model:lease.model,messages:lease.messages,max_tokens:lease.max_tokens,stream:false}:undefined;
 const guard=createGuard({approvedBody,expiresAt:lease?lease.expires_at*1000:undefined,ingressKey:process.env.NYRA_OMNI_INGRESS_KEY,routerKey:process.env.NYRA_OMNI_ROUTER_KEY,onForwardStart:()=>permit.start(),onForwardEnd:()=>{permit.end();console.log(JSON.stringify(permit.counts))}});
 http.createServer(guard).listen(3130,'127.0.0.1');
}
