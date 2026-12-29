import net from "node:net";
import fs from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

export async function recoverStaleSocket(socketPath) {
  const dir=fs.lstatSync(dirname(socketPath));
  if(!dir.isDirectory()||dir.uid!==process.getuid()||(dir.mode&0o777)!==0o700)
    throw new Error("Unsafe relay directory");
  let st;
  try{st=fs.lstatSync(socketPath);}catch(e){if(e.code==="ENOENT")return;throw e;}
  const safe=(s)=>s.isSocket()&&s.uid===process.getuid()&&(s.mode&0o777)===0o600&&s.nlink===1;
  if(!safe(st))throw new Error("Unsafe relay socket");
  const refused=await new Promise((resolve,reject)=>{
    const c=net.createConnection({path:socketPath});
    c.once("connect",()=>{c.destroy();resolve(false)});
    c.once("error",e=>{c.destroy();if(e.code==="ECONNREFUSED")resolve(true);else reject(e)});
    c.setTimeout(2000,()=>{c.destroy();reject(new Error("Relay probe timed out"))});
  });
  if(!refused)throw new Error("Live relay socket; refusing cleanup");
  const current=fs.lstatSync(socketPath);
  if(!safe(current)||current.dev!==st.dev||current.ino!==st.ino)
    throw new Error("Relay socket changed; refusing cleanup");
  fs.unlinkSync(socketPath);
}
async function main(){
  const socketPath="/relay/gateway.sock";
  await recoverStaleSocket(socketPath);
  process.umask(0o077);
  const server=net.createServer(client=>{
    const target=net.createConnection({host:"127.0.0.1",port:19190});
    const close=()=>{client.destroy();target.destroy()};
    client.on("error",close);target.on("error",close);
    client.on("close",()=>target.destroy());target.on("close",()=>client.destroy());
    client.setTimeout(1800000,close);target.setTimeout(1800000,close);
    client.pipe(target);target.pipe(client);
  });
  server.maxConnections=32;
  server.on("error",()=>process.exit(1));
  server.listen(socketPath,()=>fs.chmodSync(socketPath,0o600));
  for(const sig of ["SIGINT","SIGTERM"])process.on(sig,()=>server.close(()=>process.exit(0)));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>process.exit(1));
