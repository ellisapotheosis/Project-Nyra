// Real local Chromium UI checks; no live lead/API calls or external assets.
import { chromium, expect } from "@playwright/test";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";

const mime = {".html":"text/html", ".css":"text/css", ".js":"text/javascript",
  ".json":"application/json", ".png":"image/png", ".jpg":"image/jpeg",
  ".jpeg":"image/jpeg", ".svg":"image/svg+xml", ".woff2":"font/woff2",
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
      await expect(page.getByRole("heading",{level:1})).toBeVisible();
      await expect(page.getByRole("link",{name:"Classic",exact:true})).toHaveAttribute("aria-current","page");
      await noOverflow(page);
      await skipLink(page);
      await page.getByRole("link",{name:"Spatial",exact:true}).click();
      await expect(page).toHaveURL(nyra.origin+"/3d/");
      await expect(page.getByRole("link",{name:"Spatial",exact:true})).toHaveAttribute("aria-current","page");
      await expect(page.getByRole("heading",{name:"See the whole pipeline."})).toBeVisible();
      await noOverflow(page);
      const images = page.locator("img[src^='/characters/']");
      await expect(images).toHaveCount(4);
      for (const image of await images.all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(()=>image.evaluate(el=>el.complete && el.naturalWidth>0)).toBe(true);
      }
      await page.getByRole("link",{name:"Return to classic view"}).click();
      await expect(page).toHaveURL(nyra.origin+"/");
      expect(errors).toEqual([]);
      console.log(`Nyra classic/spatial: ${width}px, navigation, focus, and four rendered images passed.`);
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
      expect(errors).toEqual([]);
      console.log(`RateHunter spatial: ${width}px, keyboard bypass, phone CTA, reduced motion passed.`);
    } finally { await spatial.close(); }
  }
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
