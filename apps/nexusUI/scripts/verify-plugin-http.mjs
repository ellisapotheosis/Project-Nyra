// Synthetic integration check of the built standalone HTTP server. No gateway,
// credentials, actual browser, provider calls, or production environment.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createCipheriv, createHmac } from "node:crypto";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { accessSync } from "node:fs";

const server = fileURLToPath(new URL("../.next/standalone/apps/nexusUI/server.js", import.meta.url));
accessSync(server);
const key = Buffer.alloc(32, 123); // synthetic only
const parent = "http://127.0.0.1:14001";
const issue = (overrides = {}, age = 0) => {
  const ts = Math.floor(Date.now() / 1000) - age;
  const hdr = Buffer.alloc(25); hdr[0] = 128; hdr.writeBigUInt64BE(BigInt(ts), 1);
  const enc = createCipheriv("aes-128-cbc", key.subarray(16), hdr.subarray(9));
  const body = Buffer.concat([hdr, enc.update(JSON.stringify({plugin:"nyra-nexus",user_id:"owner-1",user_role:"proxy_admin",exp:ts+30,...overrides})), enc.final()]);
  return Buffer.concat([body, createHmac("sha256",key.subarray(0,16)).update(body).digest()]).toString("base64url").padEnd(Math.ceil((body.length+32)/3)*4,"=");
};
async function run(mode, verify) {
  // Obtain a vacant port; the child must then actually start on the same port.
  // No standalone process may be reused and a bind race is an error.
  const socket = createServer();
  socket.listen(0,"127.0.0.1"); await once(socket,"listening");
  const port = socket.address().port;
  await new Promise((resolve,reject) => socket.close(error => error ? reject(error) : resolve()));
  const origin = `http://127.0.0.1:${port}`;
  const env = {PATH: process.env.PATH ?? "", NODE_ENV:"production", NEXT_TELEMETRY_DISABLED:"1", HOSTNAME:"127.0.0.1", PORT:String(port)};
  if (mode !== "disabled") Object.assign(env, {NYRA_NEXUS_PLUGIN_MODE:"1", NYRA_NEXUS_PLUGIN_ORIGIN:origin, NYRA_NEXUS_PLUGIN_PARENT_ORIGIN:parent, NYRA_NEXUS_PLUGIN_OWNER_ID:"owner-1"});
  if (mode === "enabled") env.NYRA_NEXUS_PLUGIN_AUTH_KEY = key.toString("base64url")+"=";
  const child = spawn(process.execPath,[server],{env,stdio:["ignore","pipe","pipe"]});
  let ready = false;
  // Don't relay raw server output. Check only the expected readiness marker.
  child.stdout.on("data", chunk => { if (chunk.toString().includes("Ready in")) ready = true; });
  child.stderr.resume();
  const done = once(child,"exit");
  try {
    for (let n=0; n<80 && !ready && child.exitCode === null; n++) await delay(100);
    assert.equal(ready,true,"standalone startup not ready");
    assert.equal(child.exitCode,null);
    const req = (path, options = {}) => fetch(origin+path,{...options,redirect:"error",signal:AbortSignal.timeout(5000)});
    const post = (claim, from=origin) => req("/api/plugin-auth",{method:"POST",headers:{origin:from,"content-type":"application/json"},body:JSON.stringify({session_claim:claim})});
    await verify({req,post,origin});
  } finally {
    if (child.exitCode === null) child.kill("SIGTERM");
    let timer;
    try { await Promise.race([done,new Promise(resolve=>{timer=setTimeout(()=>{child.kill("SIGKILL"); resolve();},2000);})]); }
    finally {clearTimeout(timer);}
  }
}
await run("enabled",async ({req,post})=>{
  const root=await req("/"); assert.equal(root.status,200); assert.equal(root.headers.get("content-security-policy"),`frame-ancestors ${parent}`); assert.match(await root.text(),/LiteLLM plugin sign-in/);
  const manifest=await req("/api/plugin-manifest"); assert.equal(manifest.status,200);assert.equal((await manifest.json()).name,"nyra-nexus");
  const good=await post(issue()); assert.equal(good.status,200);assert.deepEqual(await good.json(),{authenticated:true});assert.equal(good.headers.get("cache-control"),"no-store");
  for (const candidate of [issue({user_role:"internal_user"}),issue({user_id:"different-owner"}),issue({plugin:"other"}),issue({},60),""]) {
    assert.notEqual((await post(candidate)).status,200);
  }
  assert.equal((await post(issue(),parent)).status,403);
  assert.equal((await (await req("/api/status")).json()).probes[0].status,"unknown");
  console.log("PASS compiled plugin owner, role, audience, expiry, origin, direct load, static status");
});
await run("missing-key",async ({req,post})=>{
  const root=await req("/");assert.equal(root.headers.get("content-security-policy"),"frame-ancestors 'none'");assert.match(await root.text(),/Plugin configuration is incomplete/);
  assert.equal((await req("/api/plugin-manifest")).status,404);assert.equal((await post(issue())).status,404);
  assert.equal((await (await req("/api/status")).json()).probes[0].status,"unknown");
  console.log("PASS missing claim key fails closed");
});
await run("disabled",async ({req,post})=>{
  const root=await req("/");assert.equal(root.status,200);assert.equal(root.headers.get("content-security-policy"),null);
  assert.equal((await req("/api/plugin-manifest")).status,404);assert.equal((await post(issue())).status,404);
  console.log("PASS standalone rollback disables plugin endpoints");
});
