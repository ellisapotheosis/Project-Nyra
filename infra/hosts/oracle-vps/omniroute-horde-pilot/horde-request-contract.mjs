import fs from 'node:fs';
// This is the same immutable JSON mounted for both Python and Node guard layers.
const c=JSON.parse(fs.readFileSync(new URL('../tools/horde_request_contract.json',import.meta.url),'utf8'));
export const MODEL=c.model,MAX_REQUEST_BYTES=c.max_request_bytes,MAX_LEASE_BYTES=c.max_lease_bytes,MAX_OUTPUT_TOKENS=c.max_output_tokens;
export function requestBody(x){
 if(!x||Array.isArray(x)||typeof x!=='object'||Object.keys(x).sort().join(',')!=='max_tokens,messages,model,stream'||x.model!==MODEL||x.stream!==false||!Number.isInteger(x.max_tokens)||x.max_tokens<1||x.max_tokens>MAX_OUTPUT_TOKENS||!Array.isArray(x.messages)||x.messages.length!==1)throw Error('request contract');
 const m=x.messages[0];if(!m||Array.isArray(m)||typeof m!=='object'||Object.keys(m).sort().join(',')!=='content,role'||m.role!=='user'||typeof m.content!=='string'||!m.content||Buffer.from(m.content,'utf8').toString('utf8')!==m.content)throw Error('message contract');
 const body={model:MODEL,messages:[{role:'user',content:m.content}],max_tokens:x.max_tokens,stream:false};
 if(Buffer.byteLength(JSON.stringify(body),'utf8')>MAX_REQUEST_BYTES)throw Error('serialized request size');return body;
}
export function wireBody(x){return JSON.stringify(requestBody(x))}
