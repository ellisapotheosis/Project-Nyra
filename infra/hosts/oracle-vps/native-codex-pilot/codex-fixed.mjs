#!/usr/bin/env node
import { spawn } from "node:child_process";
import { mkdirSync, lstatSync, openSync, fstatSync, writeFileSync, closeSync, constants } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {createHash} from "node:crypto";
const expected = ["app-server", "--strict-config", "--forced-login-method", "chatgpt", "--listen", "stdio://", "--log-dir", "/home/nyra/native-app-server-logs", "-c", "forced_login_method=\"chatgpt\"", "-c", "approval_policy=\"on-request\"", "-c", "sandbox_mode=\"read-only\"", "-c", "web_search=\"disabled\"", "-c", "mcp_servers={}", "-c", "features.apps=false", "-c", "features.plugins=false", "-c", "features.shell_tool=false", "-c", "features.shell_snapshot=false", "-c", "features.remote_plugin=false", "-c", "features.plugin_sharing=false", "-c", "features.skill_mcp_dependency_install=false", "-c", "features.multi_agent=false", "-c", "features.multi_agent_v2=false", "-c", "features.in_app_browser=false", "-c", "features.in_app_local_automation=false", "-c", "features.in_app_voice=false", "-c", "features.in_app_dictation=false", "-c", "features.in_app_updates=false", "-c", "features.code_mode=false", "-c", "features.code_mode_host=false", "-c", "features.computer_use=false"];
const normalizedExpected=["-c","forced_login_method=\"chatgpt\"","-c","approval_policy=\"on-request\"","-c","sandbox_mode=\"read-only\"","-c","web_search=\"disabled\"","-c","mcp_servers={}","-c","features.apps=false","-c","features.plugins=false","-c","features.shell_tool=false","-c","features.shell_snapshot=false","-c","features.remote_plugin=false","-c","features.plugin_sharing=false","-c","features.skill_mcp_dependency_install=false","-c","features.multi_agent=false","-c","features.multi_agent_v2=false","-c","features.in_app_browser=false","-c","features.in_app_local_automation=false","-c","features.in_app_voice=false","-c","features.in_app_dictation=false","-c","features.in_app_updates=false","-c","features.code_mode=false","-c","features.code_mode_host=false","-c","features.computer_use=false","-c","cli_auth_credentials_store=\"ephemeral\"","-c","thread_unload_delay_secs=0","app-server","--strict-config","--forced-login-method","chatgpt","--listen","stdio://","--log-dir","/home/nyra/native-app-server-logs"];
export function appendAudit(home, entry) {
  const uid=process.getuid();
  const privateDir=(p)=>{const st=lstatSync(p);if(!st.isDirectory()||st.uid!==uid||(st.mode&0o777)!==0o700)throw new Error("Unsafe audit directory");};
  privateDir(home);
  const dir=join(home,"native-app-server-logs");
  try{mkdirSync(dir,{mode:0o700});}catch(e){if(e.code!=="EEXIST")throw e;}
  privateDir(dir);
  const path=join(dir,"fixed-argv-audit.log");
  const fd=openSync(path,constants.O_WRONLY|constants.O_APPEND|constants.O_CREAT|constants.O_NOFOLLOW|constants.O_NONBLOCK,0o600);
  try{
    const st=fstatSync(fd), current=lstatSync(path);
    if(!st.isFile()||st.uid!==uid||(st.mode&0o777)!==0o600||st.nlink!==1||current.dev!==st.dev||current.ino!==st.ino)throw new Error("Unsafe audit file");
    writeFileSync(fd,JSON.stringify(entry)+"\n");
  }finally{closeSync(fd);}
}
function main() {
  const argv=process.argv.slice(2);
  const exact=JSON.stringify(argv)===JSON.stringify(expected)||JSON.stringify(argv)===JSON.stringify(normalizedExpected);
  const readonly=JSON.stringify(argv)===JSON.stringify(["--version"])||JSON.stringify(argv)===JSON.stringify(["features","list"]);
  const digest=createHash("sha256").update(JSON.stringify(argv)).digest("hex");
  const safe=(exact||readonly)?argv.map((x,i)=>x.startsWith("--") ? x.split("=",1)[0] : (argv[i-1]==="-c" ? x.split("=",1)[0] : "[arg]")):[];
  try{appendAudit("/home/nyra",{allowed:exact||readonly,kind:exact?"app-server":readonly?"metadata":"reject",argc:argv.length,digest,flags:safe});}catch{process.stderr.write("Unsafe native audit state; refusing launch\n");process.exit(126);}
  if(!exact&&!readonly){process.stderr.write("Fixed native argv rejected\n");process.exit(126)}
  const child=spawn("/opt/codex/bin/codex",argv,{stdio:"inherit",shell:false,env:process.env});
  for(const sig of ["SIGINT","SIGTERM"]) process.on(sig,()=>child.kill(sig));
  child.on("error",()=>process.exit(126));
  child.on("exit",(code,signal)=>process.exit(code??(signal?128:1)));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
