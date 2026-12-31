// Real local Chromium UI checks; no live lead/API calls or external assets.
import { chromium, expect } from "@playwright/test";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";

const mime = {".html":"text/html", ".css":"text/css", ".js":"text/javascript",
  ".json":"application/json", ".png":"image/png", ".jpg":"image/jpeg",
  ".jpeg":"image/jpeg", ".webp":"image/webp", ".svg":"image/svg+xml", ".woff2":"font/woff2",
  ".txt":"text/plain", ".ico":"image/x-icon"};
async function start(rootPath) {
  const root = resolve(rootPath);
  const server = createServer(async (req, res) => {
    try {
      let path = resolve(root, "." + decodeURIComponent(new URL(req.url, "http://localhost").pathname));
      if (path !== root && !path.startsWith(root + sep)) throw Error("outside root");
      if ((await stat(path)).isDirectory()) path = resolve(path,"index.html");
      const body = await readFile(path);
      res.writeHead(200,{"Content-Type":mime[extname(path)] ?? "application/octet-stream"});
      res.end(body);
    } catch { res.writeHead(404); res.end("Not found"); }
  });
  await new Promise((accept, reject) => {
    server.once("error",reject);
    server.listen(0, "127.0.0.1", accept);
  });
  return { origin:`http://127.0.0.1:${server.address().port}`,
    close:()=>new Promise(resolveClose=>server.close(resolveClose)) };
}

async function contextFor(browser, origin, width, reducedMotion = "reduce") {
  const context = await browser.newContext({viewport:{width,height:900}, reducedMotion});
  // Disable external network requests: the test must be self-contained, and
  // no live customer/AI endpoints can be contacted by the browser.
  await context.route("**/*", route =>
    route.request().url().startsWith(origin + "/") ? route.continue() : route.abort());
  return context;
}
async function noOverflow(page) {
  const dimensions = await page.evaluate(() => ({
    viewport:document.documentElement.clientWidth,
    html:document.documentElement.scrollWidth, body:document.body.scrollWidth
  }));
  expect(dimensions.html).toBeLessThanOrEqual(dimensions.viewport + 1);
  expect(dimensions.body).toBeLessThanOrEqual(dimensions.viewport + 1);
}
async function skipLink(page) {
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link",{name:"Skip to content"})).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
}

const nyra = await start("apps/projectnyra-landing/out");
const ratehunter = await start("apps/ratehunter-3d");
let browser;
try {
  browser = await chromium.launch(process.env.NYRA_SMOKE_CHROMIUM ? {executablePath:process.env.NYRA_SMOKE_CHROMIUM} : {});
  for (const width of [320,390,1440]) {
    const context = await contextFor(browser,nyra.origin,width);
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror",err=>errors.push(err.message));
      await page.goto(nyra.origin+"/");
      await expect(page.getByRole("heading",{level:1,name:/Reality is a protocol/})).toBeVisible();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href","https://projectnyra.com/");
      const navigation=page.getByRole("navigation",{name:"Project Nyra",exact:true});
      await expect(navigation.getByRole("link",{name:"Experience",exact:true})).toHaveAttribute("aria-current","page");
      await expect(navigation.getByRole("link",{name:"Experience",exact:true})).toHaveAttribute("href","/");
      await expect(navigation.getByRole("link",{name:"Overview",exact:true})).toHaveCount(1);
      await expect(page.getByRole("button",{name:"Enable 3D command deck"})).toHaveCount(0);
      await expect(page.locator('div[class*="deckLayer"] canvas')).toHaveCount(0);
      const enter=page.getByRole("link",{name:/Enter the experience/});
      await expect(enter).toBeVisible();
      await expect(enter).toHaveAttribute("href","#awaken");
      if(width<=390){
        const rect=await enter.boundingBox();
        expect(rect).not.toBeNull();
        expect(rect.y+rect.height).toBeLessThanOrEqual(820);
      }
      await noOverflow(page);
      await skipLink(page);
      await navigation.getByRole("link",{name:"Overview",exact:true}).click();
      await expect(page).toHaveURL(nyra.origin+"/3d/");
      await expect(page.getByRole("navigation",{name:"Project Nyra",exact:true}).getByRole("link",{name:"Overview",exact:true})).toHaveAttribute("aria-current","page");
      await expect(page.getByRole("heading",{name:"The neural command deck for modern brokers."})).toBeVisible();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href","https://projectnyra.com/3d/");
      await expect(page.getByRole("region",{name:"Workflow constellation"}).locator("[data-renderer]")).toHaveAttribute("data-renderer","fallback");
      await expect(page.getByRole("button",{name:"Rotate scene"})).toBeDisabled();
      await noOverflow(page);
      const images = page.getByRole("region",{name:"Workflow tour"}).locator("img");
      const canonicalArt = ["nyra-identity.webp","nyra-operational.webp","nyra-eye.webp","nyra-turnaround.webp"];
      await expect(images).toHaveCount(canonicalArt.length);
      for (const [index, name] of canonicalArt.entries()) {
        const image = images.nth(index);
        await expect(image).toHaveAttribute("src", "/cinematic/canon/" + name);
        await image.scrollIntoViewIfNeeded();
        await expect.poll(()=>image.evaluate(el=>el.complete && el.naturalWidth>0)).toBe(true);
      }
      await page.getByRole("link",{name:"Return to the cinematic experience"}).click();
      await expect(page).toHaveURL(nyra.origin+"/");
      await page.goto(nyra.origin+"/cinematic/");
      await expect(page.getByRole("heading",{level:1,name:/Reality is a protocol/})).toBeVisible();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href","https://projectnyra.com/");
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content",/noindex/);
      const aliasNavigation=page.getByRole("navigation",{name:"Project Nyra",exact:true});
      await expect(aliasNavigation.getByRole("link",{name:"Overview",exact:true})).toHaveAttribute("href","/3d/");
      await aliasNavigation.getByRole("link",{name:"Experience",exact:true}).click();
      await expect(page).toHaveURL(nyra.origin+"/");
      expect(errors).toEqual([]);
      console.log(`Nyra cinematic/overview/alias: ${width}px, navigation, focus, and four rendered images passed.`);
    } finally { await context.close(); }
    const spatial = await contextFor(browser,ratehunter.origin,width);
    try {
      const page = await spatial.newPage();
      const errors = [];
      page.on("pageerror",err=>errors.push(err.message));
      await page.goto(ratehunter.origin+"/");
      await expect(page.getByRole("heading",{level:1})).toBeVisible();
      await expect(page.getByRole("link",{name:"Call Ellis"}).first()).toHaveAttribute("href","tel:+19494499570");
      await noOverflow(page);
      await skipLink(page);
      await expect(page.locator("#motion-toggle")).toBeDisabled();
      await expect(page.locator("#nyra-metatron")).toHaveAttribute("data-renderer","fallback");
      expect(errors).toEqual([]);
      console.log(`RateHunter spatial: ${width}px, keyboard bypass, phone CTA, reduced motion passed.`);
    } finally { await spatial.close(); }
  }
  // Explicit software WebGL for the controlled, local fixture. This verifies
  // the actual rendering path, not target laptop GPU performance.
  const spatialGpu = await chromium.launch({
    ...(process.env.NYRA_SMOKE_CHROMIUM ? {executablePath:process.env.NYRA_SMOKE_CHROMIUM} : {}),
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]
  });
  try {
    const context=await contextFor(spatialGpu,nyra.origin,390,"no-preference");
    try {
      const page=await context.newPage();
      const errors=[];
      page.on("pageerror",err=>errors.push(err.message));
      await page.goto(nyra.origin+"/3d/");
      const stage=page.getByRole("region",{name:"Workflow constellation"}).locator("[data-renderer]");
      const control=page.getByRole("button",{name:"Rotate scene"});
      await expect(stage).toHaveAttribute("data-renderer","webgl");
      expect(await stage.locator("canvas").evaluate(canvas=>{
        const gl=canvas.getContext("webgl");
        return Boolean(gl && gl.getParameter(gl.VERSION) && gl.drawingBufferWidth>1 && gl.drawingBufferHeight>1);
      })).toBe(true);
      await expect(control).toHaveAttribute("aria-pressed","false");
      await control.click();
      await expect(control).toHaveAttribute("aria-pressed","true");
      await expect(stage).toHaveAttribute("data-motion","playing");
      await control.click();
      await expect(stage).toHaveAttribute("data-motion","paused");
      await page.emulateMedia({reducedMotion:"reduce"});
      await expect(stage).toHaveAttribute("data-renderer","fallback");
      await expect(control).toBeDisabled();
      await page.emulateMedia({reducedMotion:"no-preference"});
      await expect(stage).toHaveAttribute("data-renderer","webgl");
      await noOverflow(page);
      expect(errors).toEqual([]);
      console.log("Nyra spatial: actual software WebGL draw, motion controls and reduced-motion transition verified.");
    } finally { await context.close(); }
    const fallback=await contextFor(spatialGpu,nyra.origin,320,"no-preference");
    try {
      await fallback.addInitScript(()=>{
        const original=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(type,...args) {
          return type==="webgl"||type==="webgl2" ? null : original.call(this,type,...args);
        };
      });
      const page=await fallback.newPage();
      await page.goto(nyra.origin+"/3d/");
      await expect(page.getByRole("region",{name:"Workflow constellation"}).locator("[data-renderer]")).toHaveAttribute("data-renderer","fallback");
      await expect(page.getByRole("button",{name:"Rotate scene"})).toBeDisabled();
      await expect(page.getByRole("heading",{name:"Lead intake"})).toBeVisible();
      await noOverflow(page);
      console.log("Nyra spatial: no-WebGL fallback preserves content and navigation.");
      await page.goto(nyra.origin+"/");
      await page.getByRole("button",{name:"Enable 3D command deck"}).click();
      await expect(page.getByText("3D unavailable. Storyboard retained.",{exact:true})).toBeVisible();
      await expect(page.locator('div[class*="deckLayer"] canvas')).toHaveCount(0);
      await expect(page.getByRole("heading",{name:"Meet Nyra."})).toBeVisible();
      await page.getByRole("button",{name:"Email",exact:true}).click();
      await expect(page.getByText("Document question",{exact:true})).toBeVisible();
      await noOverflow(page);
      console.log("Nyra primary experience: no-WebGL fallback retains storyboard and interactive signals.");
    } finally { await fallback.close(); }
    const forced = await contextFor(spatialGpu,nyra.origin,1440,"no-preference");
    try {
      await forced.addInitScript(()=>{
        window.__indigoContextRequests=0;
        const original=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(type,...args){
          if(type==="webgl2"&&this.closest('[data-prism="oil"]'))window.__indigoContextRequests++;
          return original.call(this,type,...args);
        };
      });
      const page=await forced.newPage();
      await page.emulateMedia({forcedColors:"active"});
      await page.goto(nyra.origin+"/");
      const oil=page.locator('[data-prism="oil"]');
      const canvas=oil.locator("canvas");
      await oil.hover();
      // Wait through a frame window to prove forced-colors does not initialize a hidden renderer.
      await page.waitForTimeout(250);
      await expect(canvas).toHaveAttribute("data-ready","false");
      expect(await page.evaluate(()=>window.__indigoContextRequests)).toBe(0);
      await page.emulateMedia({forcedColors:"none"});
      await expect(canvas).toHaveAttribute("data-ready","true");
      expect(await page.evaluate(()=>window.__indigoContextRequests)).toBe(1);
      await page.emulateMedia({forcedColors:"active"});
      await expect(canvas).toHaveAttribute("data-ready","false");
      await oil.press("Enter");
      await expect(page).toHaveURL(nyra.origin+"/#awaken");
      console.log("Nyra indigo CTA: forced-colors skips hidden WebGL initialization, stops rendering and retains native keyboard navigation.");
    } finally { await forced.close(); }
    const rateGpu = await contextFor(spatialGpu,ratehunter.origin,390,"no-preference");
    try {
      const page=await rateGpu.newPage();
      const errors=[];
      page.on("pageerror",err=>errors.push(err.message));
      await page.goto(ratehunter.origin+"/");
      const scene=page.locator("#nyra-metatron");
      await expect(scene).toHaveAttribute("data-renderer","webgl");
      expect(await scene.locator("canvas").evaluate(canvas=>{
        const gl=canvas.getContext("webgl");
        return Boolean(gl && gl.getParameter(gl.VERSION) && gl.drawingBufferWidth>1);
      })).toBe(true);
      const control=page.locator("#motion-toggle");
      await control.click();
      await expect(control).toHaveAttribute("aria-pressed","true");
      await expect(page.locator("body")).not.toHaveClass(/motion-running/);
      await control.click();
      await expect(page.locator("body")).toHaveClass(/motion-running/);
      await page.emulateMedia({reducedMotion:"reduce"});
      await expect(scene).toHaveAttribute("data-renderer","fallback");
      await expect(control).toBeDisabled();
      await page.emulateMedia({reducedMotion:"no-preference"});
      await expect(scene).toHaveAttribute("data-renderer","webgl");
      await noOverflow(page);
      expect(errors).toEqual([]);
      console.log("RateHunter spatial: actual software WebGL, shared motion pause/resume and reduced-motion fallback verified.");
      const simulatedLoss = await scene.locator("canvas").evaluate(canvas=>{
        const gl=canvas.getContext("webgl");
        const extension=gl?.getExtension("WEBGL_lose_context");
        if (!extension) return false;
        extension.loseContext();
        return true;
      });
      if (simulatedLoss) {
        await expect(scene).toHaveAttribute("data-renderer","fallback");
        await expect(page.getByRole("link",{name:"Call Ellis"}).first()).toBeVisible();
        console.log("RateHunter spatial: simulated context loss restored the illustration.");
      }
    } finally { await rateGpu.close(); }
    const rateFallback=await contextFor(spatialGpu,ratehunter.origin,320,"no-preference");
    try {
      await rateFallback.addInitScript(()=>{
        const original=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(type,...args) {
          return type==="webgl"||type==="webgl2" ? null : original.call(this,type,...args);
        };
      });
      const page=await rateFallback.newPage();
      await page.goto(ratehunter.origin+"/");
      await expect(page.locator("#nyra-metatron")).toHaveAttribute("data-renderer","fallback");
      await expect(page.getByRole("link",{name:"Call Ellis"}).first()).toHaveAttribute("href","tel:+19494499570");
      await noOverflow(page);
      console.log("RateHunter spatial: no-WebGL fallback retains contact navigation.");
    } finally { await rateFallback.close(); }
  } finally { await spatialGpu.close(); }
  const motion = await contextFor(browser,ratehunter.origin,390,"no-preference");
  try {
    const page = await motion.newPage();
    await page.goto(ratehunter.origin+"/");
    const control = page.locator("#motion-toggle");
    await expect(control).toBeEnabled();
    await control.click();
    await expect(control).toHaveAttribute("aria-pressed","true");
    await expect(page.locator("body")).not.toHaveClass(/motion-running/);
    await control.click();
    await expect(control).toHaveAttribute("aria-pressed","false");
    await expect(page.locator("body")).toHaveClass(/motion-running/);
    console.log("RateHunter spatial motion pause and resume verified.");
  } finally { await motion.close(); }
} finally {
  await browser?.close();
  await Promise.all([nyra.close(),ratehunter.close()]);
}
