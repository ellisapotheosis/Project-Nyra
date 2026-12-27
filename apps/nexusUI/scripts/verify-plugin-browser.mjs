// Synthetic loopback-only browser check. Start the test plugin with the
// fixture settings in NEXUS-PLUGIN.md; never point it at a real gateway.
import http from "node:http";
import {createCipheriv,createHmac} from "node:crypto";
import assert from "node:assert/strict";
import {chromium} from "@playwright/test";
const key=Buffer.alloc(32,123), origin="http://127.0.0.1:13016";
const token=(role="proxy_admin",age=0)=>{
 const ts=Math.floor(Date.now()/1000)-age, hdr=Buffer.alloc(25); hdr[0]=128; hdr.writeBigUInt64BE(BigInt(ts),1);
 const enc=createCipheriv("aes-128-cbc",key.subarray(16),hdr.subarray(9));
 const body=Buffer.concat([hdr,enc.update(JSON.stringify({plugin:"nyra-nexus",user_id:"owner-1",user_role:role,exp:ts+30})),enc.final()]);
 return Buffer.concat([body,createHmac("sha256",key.subarray(0,16)).update(body).digest()]).toString("base64url").padEnd(Math.ceil((body.length+32)/3)*4,"=");
};
function serve(port) {
 const s=http.createServer((req,res)=>{
  const url=new URL(req.url,"http://localhost");
  const role=url.searchParams.get("role")||"proxy_admin";
  const claim=token(role,Number(url.searchParams.get("age")||0));
  res.writeHead(200,{"Content-Type":"text/html"});res.end(`<html><body><h1>Synthetic LiteLLM parent</h1><iframe id="workspace" src="${origin}/" style="width:100%;height:90vh;border:0"></iframe><script>const f=document.querySelector("#workspace"); const ping=()=>f.contentWindow.postMessage({type:"litellm-auth",session_claim:${JSON.stringify(claim)}},${JSON.stringify(origin)});f.addEventListener("load",ping);setTimeout(ping,1000);</script></body></html>`);
 });return new Promise(r=>s.listen(port,"127.0.0.1",()=>r(s)));
}
const a=await serve(14001),b=await serve(14002);
let browser;
try{
 browser=await chromium.launch({...(process.env.NYRA_TEST_CHROMIUM ? {executablePath:process.env.NYRA_TEST_CHROMIUM} : {}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[]; const authRequests=[]; const statusRequests=[];
 page.on("pageerror", e=>errors.push(String(e)));page.on("request",r=>{if(r.url().endsWith("/api/plugin-auth"))authRequests.push(r.url());if(r.url().endsWith("/api/status")) statusRequests.push(r.url());});
 await page.goto(origin+"/"); await page.getByRole("heading",{name:"LiteLLM plugin sign-in"}).waitFor();assert.equal(authRequests.length,0);
 const header=await fetch(origin);assert.equal(header.headers.get("content-security-policy"),"frame-ancestors http://127.0.0.1:14001");
 const manifest=await fetch(origin+"/api/plugin-manifest");assert.equal(manifest.status,200);assert.equal((await manifest.json()).name,"nyra-nexus");
 console.log("PASS direct visit locked and frame ancestor + manifest verified");
 await page.goto("http://127.0.0.1:14002/");
 await page.waitForTimeout(1500);assert.equal(authRequests.length,0);assert.equal(await page.frameLocator("iframe").getByRole("heading",{name:"LiteLLM plugin sign-in"}).count(),0);
 console.log("PASS wrong parent blocked by CSP");
 await page.goto("http://127.0.0.1:14001/?role=internal_user");
 await page.frameLocator("iframe").getByRole("status").filter({hasText:"Owner verification failed"}).waitFor();
 console.log("PASS unauthorized role rejected");
 await page.goto("http://127.0.0.1:14001/?age=60");
 await page.frameLocator("iframe").getByRole("status").filter({hasText:"Owner verification failed"}).waitFor();
 console.log("PASS expired claim rejected");
 await page.goto("http://127.0.0.1:14001/");
 const frame=page.frameLocator("iframe");
 await frame.getByRole("heading",{name:"Nyra Nexus • Agent operations"}).waitFor();
 assert.equal(await frame.getByRole("button",{name:"Agent operations"}).getAttribute("aria-pressed"),"true");
 await frame.getByRole("button",{name:"Workers",exact:true}).click();
 assert.equal(await frame.getByRole("button",{name:"Workers",exact:true}).getAttribute("aria-pressed"),"true");
 await frame.getByRole("button",{name:"Agent operations"}).click();
 if (process.env.NYRA_TEST_SCREENSHOT) await page.screenshot({path:process.env.NYRA_TEST_SCREENSHOT});
 assert.equal(statusRequests.length,0);assert.deepEqual(errors,[]);
 console.log("PASS valid owner, navigation, no live readiness calls or JS errors");
 const status=await fetch(origin+"/api/status"); assert.equal((await status.json()).probes[0].status,"unknown");
 console.log("PASS direct status disabled");
}finally {if(browser)await browser.close();a.close();b.close();}
