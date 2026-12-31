import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cp } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const app = resolve("apps/projectnyra");
const runner = resolve(app, ".next/standalone/apps/projectnyra");
const origin = "http://127.0.0.1:3025";

// Use the same standalone layout as the existing Oracle image; no actual host,
// production services, inherited tokens or browser storage are involved.
await cp(resolve(app, "public"), resolve(runner, "public"), { recursive: true });
await cp(resolve(app, ".next/static"), resolve(runner, ".next/static"), { recursive: true });
const child = spawn(process.execPath, [resolve(runner, "server.js")], {
  cwd: runner,
  env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production",
    HOSTNAME: "127.0.0.1", PORT: "3025", NEXT_TELEMETRY_DISABLED: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (child.exitCode !== null) throw new Error("Standalone broker fixture exited");
    try {
      ready = (await fetch(origin + "/assistant", { signal: AbortSignal.timeout(500) })).ok;
      if (ready) break;
    } catch {}
    await delay(500);
  }
  assert.ok(ready, "Standalone broker fixture did not become ready");
  browser = await chromium.launch({ headless: true });
  async function assertFits(page, width, label) {
    const dimensions = await page.evaluate(() => {
      const viewport = document.documentElement.clientWidth;
      return {
        viewport, scroll: document.documentElement.scrollWidth,
        overflowing: [...document.querySelectorAll("body *")]
          .filter(el => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.right > viewport + 1 && getComputedStyle(el).visibility !== "hidden";
          }).slice(0, 12).map(el => ({
            tag: el.tagName, className: typeof el.className === "string" ? el.className.slice(0, 130) : "",
            right: Math.round(el.getBoundingClientRect().right)
          }))
      };
    });
    assert.ok(dimensions.scroll <= width, `${label} overflow at ${width}px: ${JSON.stringify(dimensions)}`);
  }
  async function checkQuoteDesk(page, width) {
    await page.goto(origin + "/quotes", {waitUntil:"networkidle"});
    await page.getByRole("heading", {name:"Quote Desk", exact:true}).waitFor();
    await assertFits(page, width, "Quote Desk");
    const submit = page.getByRole("button", {name:"Generate quote comparison"});
    assert.ok(await submit.isVisible());
    await page.getByLabel("Property Value", {exact:true}).fill("");
    await page.getByText("Enter valid scenario inputs and currency amounts to the cent to calculate illustrative ratios.").waitFor();
    assert.ok(await submit.isDisabled());
    await assertFits(page, width, "Quote Desk with incomplete inputs");
  }
  for (const width of [320, 390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const unexpected = [];
    await page.route("**/*", async (route) => {
      const url = route.request().url();
      if (url.startsWith(origin + "/")) return route.continue();
      unexpected.push(new URL(url).hostname);
      return route.abort();
    });
    await page.goto(origin + "/", { waitUntil: "networkidle" });
    await page.getByText("Illustrative workspace preview · not live metrics", { exact: true }).waitFor();
    await assertFits(page, width, "Broker home");
    await page.getByRole("button", { name: /^Change theme,/ }).click();
    await page.getByRole("menuitem", { name: "Mint Midnight Glow" }).click();
    await page.getByRole("button", { name: /current theme: Mint Midnight Glow/ }).waitFor();
    await assertFits(page, width, "Broker home with long theme");
    await page.goto(origin + "/assistant", { waitUntil: "networkidle" });
    assert.equal(await page.getByRole("heading", { name: "Nyra assistant", exact: true }).count(), 1);
    assert.equal(await page.getByText("Private inference not verified", { exact: true }).count(), 1);
    assert.equal(await page.getByRole("textbox").count(), 0);
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.querySelector("header").getBoundingClientRect().height,
      css: [...document.styleSheets].some(sheet => sheet.href?.includes("/_next/static/css/")),
    }));
    await assertFits(page, width, "Broker assistant");
    assert.ok(layout.height < 110, `Broker header too tall at ${width}px`);
    assert.ok(layout.css, "No linked CSS loaded");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), "Skip to main content");
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.id), "main-content");
    const menu = page.getByText("All tools", { exact: true });
    await menu.click();
    await page.getByRole("navigation", { name: "All workspace tools" }).waitFor({state:"visible"});
    assert.ok(await page.getByRole("link", { name: "Nexus control center" }).isVisible());
    await page.keyboard.press("Escape");
    assert.equal(await menu.evaluate(el => el.parentElement.open), false);
    await menu.click();
    await page.getByRole("link", { name: "OpenClaw readiness" }).click();
    await page.waitForURL(origin + "/tools/openclaw");
    await page.getByRole("heading", { name: "OpenClaw readiness", exact: true }).waitFor();
    assert.equal(await menu.evaluate(el => el.parentElement.open), false);
    assert.equal(await page.getByRole("textbox").count(), 0);
    await page.goto(origin + "/leads", {waitUntil:"networkidle"});
    await page.getByText("Broker data integrations are not fully qualified", {exact:true}).waitFor();
    await page.getByText("Request Failed", {exact:true}).waitFor();
    await assertFits(page, width, "Broker unavailable leads");
    await page.goto(origin + "/settings", {waitUntil:"networkidle"});
    await page.getByText("Operator sign-in is not enabled", {exact:true}).waitFor();
    assert.equal(await page.getByLabel("Password", {exact:true}).count(), 0);
    await assertFits(page, width, "Broker settings with sign-in disabled");
    await checkQuoteDesk(page, width);
    assert.deepEqual(unexpected, [], "Preview attempted non-loopback traffic");
    await page.close();
    console.log(`Broker standalone ${width}px: compact accessible navigation and private-assistant readiness passed`);
  }
  // Cover the Quote Desk's tablet and narrow desktop breakpoints without
  // broadening unrelated broker route/layout gates to new viewport sizes.
  for (const width of [768, 1024]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const unexpected = [];
    try {
      await page.route("**/*", async (route) => {
        const url = route.request().url();
        if (url.startsWith(origin + "/")) return route.continue();
        unexpected.push(new URL(url).hostname);
        return route.abort();
      });
      await checkQuoteDesk(page, width);
      assert.deepEqual(unexpected, [], "Quote Desk attempted non-loopback traffic");
      console.log(`Quote Desk standalone ${width}px: complete and incomplete inputs fit`);
    } finally {
      await page.close();
    }
  }
  const health = await fetch(origin + "/api/internal/openclaw/health");
  assert.equal(health.status, 503);
  assert.match(health.headers.get("cache-control"), /no-store/);
  const chat = await fetch(origin + "/api/internal/openclaw/chat", { method: "POST", body: "synthetic fixture only" });
  assert.equal(chat.status, 503);
  assert.match(chat.headers.get("cache-control"), /no-store/);
  console.log("Synthetic loopback health and chat routes fail closed");
  for (const [path, method] of [["/api/leads","GET"],["/api/applications","GET"],["/api/campaigns","GET"],
    ["/api/campaigns","POST"],["/api/quotes/synthetic/approve","POST"],["/api/quote/compare-loan-types","POST"]]) {
    const response = await fetch(origin + path,{method, ...(method === "POST" ? {body:"synthetic fixture only"} : {})});
    assert.equal(response.status,503, `Unqualified ${method} ${path}`);
    assert.match(response.headers.get("cache-control"), /no-store/);
  }
  console.log("Unqualified data reads and mutations reject synthetic requests");
} finally {
  await browser?.close();
  child.kill();
}
