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
  const legacyContext=await browser.newContext({javaScriptEnabled:false});
  const legacyPage=await legacyContext.newPage();
  assert.equal((await legacyPage.goto(origin+"/cinematic/"))?.status(),200);
  assert.ok(await legacyPage.getByRole("heading",{name:/Reality is a protocol/}).isVisible());
  assert.equal(await legacyPage.locator('link[rel="canonical"]').getAttribute("href"),"https://projectnyra.com/");
  assert.equal((await legacyPage.goto(origin+"/3d/"))?.status(),200);
  assert.ok(await legacyPage.getByRole("heading",{name:/neural command deck/}).isVisible());
  await legacyContext.close();
  for(const width of [320,390,1440])for(const javaScriptEnabled of [true,false]){
    const context=await browser.newContext({viewport:{width,height:820},javaScriptEnabled,reducedMotion:"reduce"});
    const page=await context.newPage();const errors=[];const requests=[];
    page.on("pageerror",error=>errors.push(error.message));
    page.on("request",request=>requests.push(request.url()));
    assert.equal((await page.goto(origin+"/",{waitUntil:"networkidle"}))?.status(),200);
    assert.ok(await page.getByRole("heading",{name:/Reality is a protocol/}).isVisible());
    if(width<=390){
      const box=await page.getByRole("link",{name:/Enter the experience/}).boundingBox();
      assert.ok(box && box.y+box.height<=820,"Primary mobile CTA must be entirely within initial viewport");
    }
    assert.equal(await page.locator("article[id]").count(),5);
    assert.equal(await page.getByRole("button",{name:"Enable 3D command deck"}).count(),0);
    assert.ok(!requests.some(url=>url.endsWith(".glb")));
    assert.ok(requests.some(url=>url.endsWith("/canon/nyra-identity.webp")),"canonical image not loaded");
    assert.equal(await page.getByText("FICTIONAL EXAMPLES",{exact:true}).count(),1);
    if(process.env.NYRA_SCREENSHOT_DIR&&javaScriptEnabled)await page.screenshot({path:resolve(process.env.NYRA_SCREENSHOT_DIR,`nyra-cinematic-hero-${width}.png`)});
    const layout=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
    assert.ok(layout[0]<=layout[1]+1,"Horizontal overflow");
    // Keyboard fragment navigation works without hydration and preserves native URL/history.
    await page.locator('nav[aria-label="Cinematic chapters"] a[href="#govern"]').press("Enter");
    await page.waitForFunction(()=>location.hash==="#govern" && document.activeElement?.id==="govern");
    assert.ok(await page.locator("#govern").evaluate(el=>el.matches(":focus-visible")&&getComputedStyle(el).outlineStyle!=="none"));
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute("href")),"#command");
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
  await page.goto(origin+"/",{waitUntil:"networkidle"});
  await page.getByRole("button",{name:"Enable 3D command deck"}).click();
  await page.getByText("LIVE 3D ENVIRONMENT",{exact:true}).waitFor({timeout:40000});
  const canvas=page.locator('div[class*="deckLayer"] canvas');
  assert.ok(await canvas.isVisible());
  const first=await canvas.screenshot();
  await page.getByRole("button",{name:"Text",exact:true}).focus();
  await page.getByRole("button",{name:"Text",exact:true}).press("Enter");
  await page.getByText("Scenario comparison",{exact:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:"Text",exact:true}).getAttribute("aria-pressed"),"true");
  await page.getByRole("button",{name:"Follow scroll again"}).click();
  await canvas.scrollIntoViewIfNeeded();
  const bounds=await canvas.boundingBox();
  await page.mouse.move(bounds.x+bounds.width*.14,bounds.y+bounds.height*.27);
  await page.waitForTimeout(350);
  const pointerFrame=await canvas.screenshot();
  assert.notDeepEqual(first,pointerFrame,"Pointer/selection must update the rendered geometry");
  await page.mouse.move(4,4);
  await page.waitForTimeout(150);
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
  console.log("PASS actual 3D command deck renders, changes on scroll and pointer/keyboard selection; returns to storyboard");
  await context.close();
  // Missing GLB must quietly return to usable storyboard.
  const fallback=await browser.newPage({viewport:{width:1440,height:820}});
  await fallback.route("**/nyra-command-deck.glb",r=>r.abort());
  await fallback.goto(origin+"/",{waitUntil:"networkidle"});
  await fallback.getByRole("button",{name:"Enable 3D command deck"}).click();
  await fallback.getByText("3D unavailable. Storyboard retained.",{exact:true}).waitFor({timeout:30000});
  assert.equal(await fallback.locator('div[class*="deckLayer"] canvas').count(),0);
  assert.ok(await fallback.getByRole("heading",{name:"Meet Nyra."}).isVisible());
  console.log("PASS blocked GLB retains storyboard");
  await fallback.close();
  const nocontext=await browser.newPage({viewport:{width:390,height:820}});
  await nocontext.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...args){if(/webgl/.test(kind))return null;return original.apply(this,[kind,...args]);};});
  await nocontext.goto(origin+"/",{waitUntil:"networkidle"});
  await nocontext.getByRole("button",{name:"Enable 3D command deck"}).click();
  await nocontext.getByText("3D unavailable. Storyboard retained.",{exact:true}).waitFor({timeout:30000});
  assert.ok(await nocontext.getByRole("button",{name:"Email",exact:true}).isEnabled());
  await nocontext.getByRole("button",{name:"Email",exact:true}).tap({force:true}).catch(()=>nocontext.getByRole("button",{name:"Email",exact:true}).click());
  await nocontext.getByText("Document question",{exact:true}).waitFor();
  console.log("PASS no WebGL on mobile retains clickable signal explorer");
  await nocontext.close();
  for(const width of [390,1440]){
    const spatial=await browser.newPage({viewport:{width,height:820},javaScriptEnabled:false});
    assert.equal((await spatial.goto(origin+"/3d/",{waitUntil:"networkidle"}))?.status(),200);
    await spatial.getByRole("link",{name:/Enter cinematic experience/}).waitFor();
    const art=spatial.locator('img[src^="/cinematic/canon/"]');
    assert.equal(await art.count(),4);
    for(let i=0;i<4;i++){
      await art.nth(i).scrollIntoViewIfNeeded();
      await art.nth(i).evaluate(img=>img.decode());
      assert.ok(await art.nth(i).evaluate(img=>img.complete&&img.naturalWidth>0));
    }
    await spatial.evaluate(()=>scrollTo(0,0));
    assert.ok(await spatial.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.NYRA_SCREENSHOT_DIR)await spatial.screenshot({path:resolve(process.env.NYRA_SCREENSHOT_DIR,`nyra-spatial-${width}.png`),fullPage:true});
    await spatial.close();
  }
  console.log("PASS spatial route original art, cinematic link, noJS desktop/mobile");
}finally{await browser.close();server.close();}

