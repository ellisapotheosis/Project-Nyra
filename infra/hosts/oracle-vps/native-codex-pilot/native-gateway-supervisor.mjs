import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

export function supervise(programs) {
  const children=[];
  let stopping=false;
  let result=1;
  let signalTimer;
  const stop=(code)=>{
    if(stopping)return;
    stopping=true;result=code;
    for(const child of children)if(child.exitCode===null&&child.signalCode===null)child.kill("SIGTERM");
    signalTimer=setTimeout(()=>{for(const child of children)if(child.exitCode===null&&child.signalCode===null)child.kill("SIGKILL")},5000);
  };
  return new Promise(resolve=>{
    let remaining=programs.length;
    const finished=()=>{
      if(--remaining===0){clearTimeout(signalTimer);resolve(result)}
    };
    for(const [file,...args] of programs){
      const child=spawn(file,args,{stdio:"inherit",shell:false});
      children.push(child);
      child.once("error",()=>stop(1));
      child.once("close",()=>{stop(1);finished()});
    }
    for(const sig of ["SIGTERM","SIGINT"])process.once(sig,()=>stop(0));
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  process.umask(0o077);
  process.exitCode=await supervise([
    [process.execPath,"/app/codex-auth-relay.mjs"],
    [process.execPath,"/app/native-gateway-uds-relay.mjs"],
    [process.execPath,"/app/openclaw.mjs","gateway"]
  ]);
}
