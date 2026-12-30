import fs from 'node:fs';
// This is the same immutable JSON mounted for both Python and Node guard layers.
// The mounted values may never widen the reviewed identity or safety ceilings.
const expected={model:'aihorde/koboldcpp/Llama-3.2-3B-Instruct',alias:'nyra-free-horde',max_request_bytes:4096,max_transport_bytes:16384,max_lease_bytes:8192,max_output_tokens:256};
let c;
try{
 c=JSON.parse(fs.readFileSync(new URL('../tools/horde_request_contract.json',import.meta.url),'utf8'));
 if(!c||Array.isArray(c)||typeof c!=='object'||Object.keys(c).length!==Object.keys(expected).length||Object.entries(expected).some(([k,v])=>c[k]!==v))throw Error('contract differs');
}catch{throw Error('invalid pinned Horde contract')}
export function readBoundedInput(maxBytes){
 const buffer=Buffer.alloc(maxBytes+1);let size=0;
 while(size<buffer.length){const n=fs.readSync(0,buffer,size,buffer.length-size,null);if(!n)break;size+=n}
 if(size>maxBytes)throw Error('input limit');
 return new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,size))
}
export const MODEL=c.model,MAX_REQUEST_BYTES=c.max_request_bytes,MAX_LEASE_BYTES=c.max_lease_bytes,MAX_OUTPUT_TOKENS=c.max_output_tokens;
export function requestBody(x){
 if(!x||Array.isArray(x)||typeof x!=='object'||Object.keys(x).sort().join(',')!=='max_tokens,messages,model,stream'||x.model!==MODEL||x.stream!==false||!Number.isInteger(x.max_tokens)||x.max_tokens<1||x.max_tokens>MAX_OUTPUT_TOKENS||!Array.isArray(x.messages)||x.messages.length!==1)throw Error('request contract');
 const m=x.messages[0];if(!m||Array.isArray(m)||typeof m!=='object'||Object.keys(m).sort().join(',')!=='content,role'||m.role!=='user'||typeof m.content!=='string'||!m.content||Buffer.from(m.content,'utf8').toString('utf8')!==m.content)throw Error('message contract');
 const body={model:MODEL,messages:[{role:'user',content:m.content}],max_tokens:x.max_tokens,stream:false};
 if(Buffer.byteLength(JSON.stringify(body),'utf8')>MAX_REQUEST_BYTES)throw Error('serialized request size');return body;
}
export function wireBody(x){return JSON.stringify(requestBody(x))}
