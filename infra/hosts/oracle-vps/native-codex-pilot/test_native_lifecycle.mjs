import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {appendAudit} from "./codex-fixed.mjs";
import {recoverStaleSocket} from "./native-gateway-uds-relay.mjs";
import {supervise} from "./native-gateway-supervisor.mjs";
const temporary=()=>fs.mkdtempSync(path.join(os.tmpdir(),"nyra-lifecycle-"));
test("fresh owner-only log dir and append file; symlink or permissive paths denied",()=>{
  const dir=temporary();
  try{
    appendAudit(dir,{test:1});
    const audit=path.join(dir,"native-app-server-logs","fixed-argv-audit.log");
    assert.equal(fs.statSync(path.dirname(audit)).mode&0o777,0o700);
    assert.equal(fs.statSync(audit).mode&0o777,0o600);
    appendAudit(dir,{test:2});
    assert.deepEqual(fs.readFileSync(audit,"utf8").trim().split("\n").map(JSON.parse),[{test:1},{test:2}]);
    fs.chmodSync(audit,0o644);assert.throws(()=>appendAudit(dir,{test:3}));
    fs.unlinkSync(audit);fs.symlinkSync("/dev/null",audit);assert.throws(()=>appendAudit(dir,{test:3}));
    fs.unlinkSync(audit);fs.rmdirSync(path.dirname(audit));fs.symlinkSync(dir,path.dirname(audit));assert.throws(()=>appendAudit(dir,{test:3}));
    fs.chmodSync(dir,0o755);assert.throws(()=>appendAudit(dir,{test:3}));
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
test("missing, regular file, symlink, live socket and stale socket handled without deleting live/foreign paths",async()=>{
  const dir=temporary(),p=path.join(dir,"gateway.sock");
  let server,child;
  try{
    await recoverStaleSocket(p);
    fs.writeFileSync(p,"sentinel",{mode:0o600});await assert.rejects(recoverStaleSocket(p));assert.equal(fs.readFileSync(p,"utf8"),"sentinel");fs.unlinkSync(p);
    fs.symlinkSync("/dev/null",p);await assert.rejects(recoverStaleSocket(p));assert.ok(fs.lstatSync(p).isSymbolicLink());fs.unlinkSync(p);
    server=net.createServer(c=>c.end());server.listen(p);await once(server,"listening");fs.chmodSync(p,0o600);
    await assert.rejects(recoverStaleSocket(p));assert.ok(fs.lstatSync(p).isSocket());
    await new Promise(r=>server.close(r));server=undefined;
    child=spawn(process.execPath,["-e",'const fs=require("node:fs"),net=require("node:net");let s=net.createServer();s.listen(process.argv[1],()=>{fs.chmodSync(process.argv[1],0o600);console.log("ready")})',p],{stdio:["ignore","pipe","ignore"]});
    await once(child.stdout,"data");child.kill("SIGKILL");await once(child,"close");child=undefined;
    fs.chmodSync(p,0o666);await assert.rejects(recoverStaleSocket(p));assert.ok(fs.lstatSync(p).isSocket());
    fs.chmodSync(p,0o600);
    const original=fs.lstatSync;
    fs.lstatSync=(target,...args)=>{
      const st=original(target,...args);
      if(target===p)st.uid=process.getuid()+1;
      return st;
    };
    try{await assert.rejects(recoverStaleSocket(p));}finally{fs.lstatSync=original}
    assert.ok(fs.lstatSync(p).isSocket());
    await recoverStaleSocket(p);assert.equal(fs.existsSync(p),false);
  }finally{if(server)server.close();if(child)child.kill("SIGKILL");fs.rmSync(dir,{recursive:true,force:true})}
});
test("sidecar exit causes supervised group to terminate, not silent partial gateway",async()=>{
  const start=Date.now();
  const code=await supervise([[process.execPath,"-e","setTimeout(()=>process.exit(1),100)"],[process.execPath,"-e","setInterval(()=>{},1000)"]]);
  assert.equal(code,1);assert.ok(Date.now()-start<7000);
});
