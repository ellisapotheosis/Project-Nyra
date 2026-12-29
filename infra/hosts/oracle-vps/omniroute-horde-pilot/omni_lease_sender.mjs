import fs from 'node:fs';
const raw=fs.readFileSync(0,'utf8');if(Buffer.byteLength(raw)>8192)process.exit(2);const body=JSON.parse(raw);
const lease=JSON.parse(fs.readFileSync('/dev/shm/nyra-approved-lease.json','utf8'));
const expected={model:lease.model,messages:lease.messages,max_tokens:lease.max_tokens,stream:false};
if(JSON.stringify(body)!==JSON.stringify(expected)||Date.now()>=lease.expires_at*1000)process.exit(2);
const key=fs.readFileSync('/dev/shm/nyra-hardcap-ingress','utf8');
const r=await fetch('http://127.0.0.1:3130/v1/chat/completions',{method:'POST',redirect:'error',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(expected),signal:AbortSignal.timeout(130000)});
const j=await r.json();if(!r.ok||j.model!==lease.model||typeof j.result!=='string'||Buffer.byteLength(j.result)>16384)process.exit(3);
console.log(JSON.stringify({result:j.result}));
