import assert from "node:assert/strict";
import { createServer } from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname} from "node:path";
const playwright=process.env.NYRA_PLAYWRIGHT_MODULE?await import(process.env.NYRA_PLAYWRIGHT_MODULE):await import("playwright");
const root=resolve("out");
const mime={".html":"text/html",".css":"text/css",".js":"text/javascript",".webp":"image/webp",".png":"image/png",".glb":"model/gltf-binary",".txt":"text/plain"};
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,"http://127.0.0.1");
    const file=resolve(root,"."+decodeURIComponent(url.pathname)+(url.pathname.endsWith("/")?"index.html":""));
    if(!file.startsWith(root+"/"))throw Error();
    const bytes=await readFile(file);
    res.writeHead(200,{"Content-Type":mime[extname(file)]??"application/octet-stream"});
    res.end(bytes);
  }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const origin="http://127.0.0.1:"+server.address().port;
const browser=await playwright.chromium.launch({headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
  args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]
});
try{
  for(const width of [320,390,1440])for(const javaScriptEnabled of [true,false]){
    const context=await browser.newContext({viewport:{width,height:820},javaScriptEnabled,reducedMotion:"reduce"});
    const page=await context.newPage();const errors=[];const requests=[];
    page.on("pageerror",error=>errors.push(error.message));
    page.on("request",request=>requests.push(request.url()));
    assert.equal((await page.goto(origin+"/cinematic/",{waitUntil:"networkidle"}))?.status(),200);
    assert.ok(await page.getByRole("heading",{name:/Reality is a protocol/}).isVisible());
    assert.equal(await page.locator("article[id]").count(),5);
    assert.equal(await page.getByRole("button",{name:"Enable 3D command deck"}).count(),0);
    assert.ok(!requests.some(url=>url.endsWith(".glb")));
    const layout=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
    assert.ok(layout[0]<=layout[1]+1,"Horizontal overflow");
    if(javaScriptEnabled){
      await page.locator("#govern").scrollIntoViewIfNeeded();
      // Align to chapter anchor, not merely partial visibility.
      await page.evaluate(()=>document.querySelector("#govern").scrollIntoView({block:"start",behavior:"instant"}));
      await page.waitForFunction(()=>document.querySelector('a[href="#govern"][aria-current="step"]'));
      await page.evaluate(()=>document.querySelector("#awaken").scrollIntoView({block:"start",behavior:"instant"}));
      await page.waitForFunction(()=>document.querySelector('a[href="#awaken"][aria-current="step"]'));
    }
    assert.deepEqual(errors,[]);
    console.log("PASS",width,"JS",javaScriptEnabled,"reduced-motion/no load/no overflow");
    await context.close();
  }
  // Actual renderer on a software WebGL backend. Real GPU performance is not measured.
  const context=await browser.newContext({viewport:{width:1440,height:820},reducedMotion:"no-preference"});
  const page=await context.newPage();const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto(origin+"/cinematic/",{waitUntil:"networkidle"});
  await page.getByRole("button",{name:"Enable 3D command deck"}).click();
  await page.getByText("LIVE 3D ENVIRONMENT",{exact:true}).waitFor({timeout:40000});
  const canvas=page.locator('div[class*="deckLayer"] canvas');
  assert.ok(await canvas.isVisible());
  const first=await canvas.screenshot();
  if(process.env.NYRA_SCREENSHOT_DIR)await page.screenshot({path:resolve(process.env.NYRA_SCREENSHOT_DIR,"cinematic-environment-awaken.png")});
  await page.evaluate(()=>document.querySelector("#govern").scrollIntoView({block:"start",behavior:"instant"}));
  await page.waitForFunction(()=>document.querySelector('a[href="#govern"][aria-current="step"]'));
  await page.waitForTimeout(300);
  const second=await canvas.screenshot();
  if(process.env.NYRA_SCREENSHOT_DIR)await page.screenshot({path:resolve(process.env.NYRA_SCREENSHOT_DIR,"cinematic-environment-govern.png")});
  assert.notDeepEqual(first,second,"Actual rendered frames must differ");
  await page.getByRole("button",{name:"Return to storyboard"}).click();
  assert.equal(await canvas.count(),0);
  assert.deepEqual(errors,[]);
  console.log("PASS actual 3D command deck renders and changes on scroll; returns to storyboard");
  await context.close();
  // Missing GLB must quietly return to usable storyboard.
  const fallback=await browser.newPage({viewport:{width:1440,height:820}});
  await fallback.route("**/nyra-command-deck.glb",r=>r.abort());
  await fallback.goto(origin+"/cinematic/",{waitUntil:"networkidle"});
  await fallback.getByRole("button",{name:"Enable 3D command deck"}).click();
  await fallback.getByText("3D unavailable. Storyboard retained.",{exact:true}).waitFor({timeout:30000});
  assert.equal(await fallback.locator('div[class*="deckLayer"] canvas').count(),0);
  assert.ok(await fallback.getByRole("heading",{name:"Meet Nyra."}).isVisible());
  console.log("PASS blocked GLB retains storyboard");
}finally{await browser.close();server.close();}
