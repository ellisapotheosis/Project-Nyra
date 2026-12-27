import test from "node:test";
import assert from "node:assert/strict";
import { createCipheriv, createHmac } from "node:crypto";
import { getPluginConfig, verifyPluginClaim, authorizePluginRequest, pluginManifest, isPluginMessage } from "../lib/plugin-contract.ts";
const now = 1800000000;
const rawKey = Buffer.alloc(32, 123);
const key = rawKey.toString("base64url") + "=";
const parent = "https://gateway.example.test";
const origin = "https://nexus.example.test";
const env = { NYRA_NEXUS_PLUGIN_MODE:"1", NYRA_NEXUS_PLUGIN_ORIGIN:origin, NYRA_NEXUS_PLUGIN_PARENT_ORIGIN:parent, NYRA_NEXUS_PLUGIN_OWNER_ID:"owner-1", NYRA_NEXUS_PLUGIN_AUTH_KEY:key };
const claim = { plugin:"nyra-nexus", user_id:"owner-1", user_role:"proxy_admin", exp:now+30 };
function issue(data=claim, ts=now, k=rawKey) {
  const head=Buffer.alloc(25); head[0]=0x80; head.writeBigUInt64BE(BigInt(ts),1); Buffer.alloc(16,5).copy(head,9);
  const cipher=createCipheriv("aes-128-cbc",k.subarray(16),head.subarray(9));
  const body=Buffer.concat([head,cipher.update(JSON.stringify(data)),cipher.final()]);
  return Buffer.concat([body,createHmac("sha256",k.subarray(0,16)).update(body).digest()]).toString("base64url").padEnd(Math.ceil((body.length+32)/3)*4,"=");
}
test("plugin configuration is disabled unless explicit and complete, and distinct secure origins are mandatory",()=>{
  assert.equal(getPluginConfig({}),null);
  assert.equal(getPluginConfig({...env,NYRA_NEXUS_PLUGIN_AUTH_KEY:""}),null);
  for (const invalid of [origin,"https://gateway.example.test/path","http://gateway.example.test","https://user@gateway.example.test","https://gateway.example.test?x=1","*"]) assert.equal(getPluginConfig({...env,NYRA_NEXUS_PLUGIN_PARENT_ORIGIN:invalid}),null);
  assert.ok(getPluginConfig(env));
  assert.ok(getPluginConfig({...env,NYRA_NEXUS_PLUGIN_ORIGIN:"http://127.0.0.1:13016",NYRA_NEXUS_PLUGIN_PARENT_ORIGIN:"http://127.0.0.1:14001"}));
});
test("upstream Fernet claim verifies only for owner/admin, matching audience and 30-second lifetime",async()=>{
  const config=getPluginConfig(env);
  assert.equal(await verifyPluginClaim(issue(),config,now),true);
  // Synthetic Python cryptography.Fernet.encrypt_at_time interoperability fixture.
  assert.equal(await verifyPluginClaim("gAAAAABrSdIALrMXoLT5uX0CMVhrAiSQBvdLiqYoxOFM-msRTHgE-hVfJ1itfheueS25d5yyQT2isqSzO5UbkabeXgJVE1nx8_m9yUO7xuq-2kZX9hJm0rVtPlCfDGgpb91_V7spWCngY3U28WpJgx7eyzUemCl6miqsyTW2i2Q4fHJ1cnNLCTMZ9Eyvuc9-mjl3e51NqjLd",config,now),true);
  for(const wrong of [{...claim,plugin:"other"},{...claim,user_id:"other"},{...claim,user_id:""},{...claim,user_role:"internal_user"},{...claim,exp:now-1},{...claim,exp:now+31},{...claim,exp:String(now+30)}]) assert.equal(await verifyPluginClaim(issue(wrong),config,now),false);
  assert.equal(await verifyPluginClaim(issue(claim,now-31),config,now),false);
  assert.equal(await verifyPluginClaim(issue(claim,now+15),config,now),false);
  assert.equal(await verifyPluginClaim(issue(claim,now,Buffer.alloc(32,9)),config,now),false);
  const token=issue(); assert.equal(await verifyPluginClaim(token.slice(0,20)+"X"+token.slice(21),config,now),false);
});
test("auth accepts only same-plugin-origin bounded JSON and returns no identity or credential", async()=>{
  const config=getPluginConfig(env);
  const req=(body, from=origin, type="application/json")=>new Request(origin+"/api/plugin-auth",{method:"POST",headers:{origin:from,"content-type":type},body});
  const good=await authorizePluginRequest(req(JSON.stringify({session_claim:issue()})),config,now);
  assert.equal(good.status,200); assert.deepEqual(await good.json(),{authenticated:true}); assert.equal(good.headers.get("cache-control"),"no-store");
  for (const request of [req(JSON.stringify({session_claim:issue()}),parent),req("x".repeat(9000)),req("{"),req(JSON.stringify({session_claim:issue()}),origin,"text/plain"),req(JSON.stringify({session_claim:issue(),role:"proxy_admin"}))]) assert.notEqual((await authorizePluginRequest(request,config,now)).status,200);
  assert.equal((await authorizePluginRequest(req("{}"),null,now)).status,404);
});
test("manifest contains navigation but no private endpoints, secrets or admin actions",()=>{
  assert.equal(pluginManifest.name,"nyra-nexus"); assert.ok(pluginManifest.nav_items.some(x=>x.key==="operations"));
  assert.doesNotMatch(JSON.stringify(pluginManifest),/https?:|key.*secret|proxy_admin/);
});
test("iframe identity message must be from the configured parent window and exact origin",()=>{
  const source={}; const event={origin:parent,source,data:{type:"litellm-auth",session_claim:issue()}};
  assert.equal(isPluginMessage(event,parent,source),true);
  assert.equal(isPluginMessage({...event,origin:origin},parent,source),false);
  assert.equal(isPluginMessage({...event,source:{}},parent,source),false);
  assert.equal(isPluginMessage({...event,data:{...event.data,session_claim:123}},parent,source),false);
});
