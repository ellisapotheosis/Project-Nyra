import assert from "node:assert/strict";
const {chromium}=process.env.NYRA_PLAYWRIGHT_MODULE?await import(process.env.NYRA_PLAYWRIGHT_MODULE):await import("playwright");
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
const root=fileURLToPath(new URL("../out/",import.meta.url));
const reserve=createServer();reserve.listen(0,"127.0.0.1");await once(reserve,"listening");
const port=reserve.address().port;await new Promise(r=>reserve.close(r));
const server=spawn("python3",["-m","http.server",String(port),"--bind","127.0.0.1","--directory",root],{stdio:"ignore"});
const origin=`http://127.0.0.1:${port}`;
let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin+"/robots.txt")).ok)break;}catch{}await new Promise(r=>setTimeout(r,50));}
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 const errors=[],external=[];
 const c=await browser.newContext({viewport:{width:1440,height:900},forcedColors:"active"});
 await c.route("**/*",r=>{if(r.request().url().startsWith(origin+"/"))return r.continue();external.push("external");return r.abort();});
 await c.addInitScript(()=>{window.__contexts=0;window.__pulses=0;const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){if(type==="webgl2")window.__contexts++;return get.call(this,type,...args);};const anim=Element.prototype.animate;Element.prototype.animate=function(...args){window.__pulses++;return anim.apply(this,args);};});
 const p=await c.newPage();p.on("pageerror",e=>errors.push(e.message));await p.goto(origin+"/");await p.waitForTimeout(200);
 const a=p.locator('a[data-prism="oil"]').first(),cv=a.locator("canvas");
 await a.hover();await p.waitForTimeout(200);assert.equal(await p.evaluate(()=>window.__contexts),0);
 const pulseBefore=await p.evaluate(()=>window.__pulses);
 await a.dispatchEvent("pointerdown",{clientX:20,clientY:20});assert.equal(await p.evaluate(()=>window.__pulses),pulseBefore);
 await p.emulateMedia({forcedColors:"none"});await p.waitForFunction(()=>document.querySelector('a[data-prism="oil"] canvas').dataset.ready==="true",{},{timeout:10000});
 assert.equal(await p.evaluate(()=>window.__contexts),1);
 await p.emulateMedia({forcedColors:"active"});await p.waitForFunction(()=>document.querySelector('a[data-prism="oil"] canvas').dataset.ready==="false");
 assert.equal(await cv.getAttribute("data-ready"),"false");
 await a.focus();await p.keyboard.press("Enter");await p.waitForURL("**/#awaken");await c.close();
 for(const width of [320,390,1440]){
   const nc=await browser.newContext({javaScriptEnabled:false,viewport:{width,height:800}});
   const q=await nc.newPage();await q.goto(origin+"/");assert.equal(await q.locator('link[rel="canonical"]').getAttribute("href"),"https://projectnyra.com/");
   const button=q.locator('a[href="#awaken"]').first();const box=await button.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width&&box.y+box.height<=800,`CTA must be in viewport at ${width}`);
   await q.goto(origin+"/cinematic/");assert.equal(await q.locator('link[rel="canonical"]').getAttribute("href"),"https://projectnyra.com/");assert.match(await q.locator('meta[name="robots"]').getAttribute("content"),/noindex/);
   await q.goto(origin+"/3d/");assert.equal(await q.locator('link[rel="canonical"]').getAttribute("href"),"https://projectnyra.com/3d/");await nc.close();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log("V20 public fallback: forced-color WebGL/pulse, native fragment, no-JS canonical 320/390/1440 PASS");
}finally{await browser?.close();server.kill();}
