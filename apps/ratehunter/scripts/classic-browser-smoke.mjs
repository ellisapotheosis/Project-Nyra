// Run after next build; supply NYRA_PLAYWRIGHT_MODULE / PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH when needed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { resolve } from "node:path";
const { chromium } = process.env.NYRA_PLAYWRIGHT_MODULE
  ? await import(process.env.NYRA_PLAYWRIGHT_MODULE) : await import("playwright");
const reservation = createServer();
await new Promise((done) => reservation.listen(0, "127.0.0.1", done));
const port = reservation.address().port;
await new Promise((done) => reservation.close(done));
const origin = "http://127.0.0.1:" + port;
const srv = spawn(process.execPath, [resolve("node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], {
  env: { HOME: process.env.HOME, PATH: process.env.PATH, NEXT_TELEMETRY_DISABLED: "1", NODE_ENV: "production" },
  stdio: "ignore",
});
const exited = new Promise((done) => srv.once("exit", done));
let browser;
try {
  for (let i = 0; i < 40; i++) {
    if (srv.exitCode !== null) throw Error("test server exited");
    try { if ((await fetch(origin)).ok) break; } catch {}
    if (i === 39) throw Error("test server unavailable");
    await new Promise((done) => setTimeout(done, 250));
  }
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}),
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
  });
  for (const width of [320, 390, 600, 900, 1440]) for (const javaScriptEnabled of [true, false]) {
    const ctx = await browser.newContext({ viewport: { width, height: 820 }, javaScriptEnabled, reducedMotion: "reduce" });
    try {
      await ctx.route("**/*", (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      const p = await ctx.newPage(), errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      assert.equal((await p.goto(origin + "/", { waitUntil: "networkidle" })).status(), 200);
      assert.equal(await p.locator("h1").count(), 1);
      assert.equal(await p.getByRole("link", { name: "Explore loan options" }).getAttribute("href"), "#services");
      assert.equal(await p.locator(".rh-header-cta").isVisible(), width > 900);
      const metrics = await p.evaluate(() => ({
        scroll: document.documentElement.scrollWidth, width: innerWidth,
        footer: [...document.querySelectorAll(".rh-footer li a")].map((x) => x.getBoundingClientRect().height),
        images: [...document.images].map((x) => x.complete && x.naturalWidth > 0),
      }));
      assert.ok(metrics.scroll <= metrics.width + 1, "horizontal overflow");
      assert.ok(metrics.footer.length && metrics.footer.every((n) => n >= 43.5));
      assert.ok(metrics.images.length && metrics.images.every(Boolean), "missing image");
      const names = await p.locator(".rh-navigation a").allTextContents();
      assert.ok(names.includes("Contact"));
      await p.locator(".rh-navigation a").first().focus();
      for (let j = 1; j < names.length; j++) {
        await p.keyboard.press("Tab");
        assert.equal((await p.evaluate(() => document.activeElement.textContent)).trim(), names[j].trim());
      }
      await p.getByRole("link", { name: "Explore loan options" }).focus();
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => location.hash === "#services");
      assert.deepEqual(errors, []);
      console.log("PASS", width, "JS", javaScriptEnabled, "focus order, 44px footer, images, no overflow");
    } finally { await ctx.close(); }
  }
} finally {
  if (browser) await browser.close();
  if (srv.exitCode === null) srv.kill("SIGTERM");
  await exited;
}
