import fs from 'node:fs';
import {MAX_REQUEST_BYTES,wireBody,readBoundedInput} from './horde-request-contract.mjs';
let lease,expected;
try{
 const raw=readBoundedInput(MAX_REQUEST_BYTES),body=JSON.parse(raw);
 if(raw!==wireBody(body))throw Error('noncanonical input');
 lease=JSON.parse(fs.readFileSync('/dev/shm/nyra-approved-lease.json','utf8'));
 if(lease.data_class!=='public'||lease.owner_reviewed!==true||!Number.isSafeInteger(lease.expires_at)||Date.now()>=lease.expires_at*1000)throw Error('invalid lease');
 expected={model:lease.model,messages:lease.messages,max_tokens:lease.max_tokens,stream:false};
 if(wireBody(body)!==wireBody(expected))throw Error('body differs');
}catch{process.stderr.write('Horde request denied\n');process.exit(2)}
const key=fs.readFileSync('/dev/shm/nyra-hardcap-ingress','utf8');
const r=await fetch('http://127.0.0.1:3130/v1/chat/completions',{method:'POST',redirect:'error',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:wireBody(expected),signal:AbortSignal.timeout(130000)});
const j=await r.json();if(!r.ok||j.model!==lease.model||typeof j.result!=='string'||Buffer.byteLength(j.result)>16384)process.exit(3);
console.log(JSON.stringify({result:j.result}));
