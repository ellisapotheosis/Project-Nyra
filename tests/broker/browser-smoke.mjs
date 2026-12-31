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
  browser = await chromium.launch({ headless: true,
    ...(process.env.NYRA_SMOKE_CHROMIUM ? { executablePath: process.env.NYRA_SMOKE_CHROMIUM } : {}) });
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

    // Exercise the cards with an isolated synthetic response; the real server's
    // unauthenticated endpoint is still checked separately below.
    const samplePrograms = [
      { type: "conventional", name: "Conventional", max_ltv: 97 },
      { type: "fha", name: "FHA", max_ltv: 96.5 },
      { type: "va", name: "VA", max_ltv: 100 },
      { type: "usda", name: "USDA", max_ltv: 100 }
    ];
    const programsUrl = origin + "/api/quote/loan-types";
    const renderPrograms = route => route.request().method() === "GET"
      ? route.fulfill({ json: { source: "mock", loan_types: samplePrograms } })
      : route.fallback();
    await page.route(programsUrl, renderPrograms);
    try {
      await page.reload({waitUntil:"networkidle"});
      await page.getByText("Conventional", {exact:true}).waitFor();
      for (const program of samplePrograms) {
        assert.ok(await page.getByText(program.name, {exact:true}).isVisible());
      }
      assert.ok(await page.getByText("SAMPLE ONLY", {exact:true}).isVisible());
      const metrics = await page.evaluate(() => {
        const form = document.querySelector("form");
        const gridFor = (id, decorated = true) => {
          const input = document.getElementById(id);
          return decorated ? input.parentElement.parentElement.parentElement : input.parentElement.parentElement;
        };
        const program = [...document.querySelectorAll("p")].find(el => el.textContent === "Conventional");
        const ratio = [...form.querySelectorAll("p")].find(el => el.textContent.trim() === "LTV");
        const grids = [
          gridFor("property_value"), gridFor("monthly_gross_income"),
          gridFor("annual_property_tax", false), ratio.parentElement.parentElement.parentElement.parentElement,
          program.parentElement.parentElement.parentElement
        ];
        const button = form.querySelector("button[type=submit]");
        const style = getComputedStyle(button);
        return {
          columns: grids.map(el => getComputedStyle(el).gridTemplateColumns.split(/\s+/).length),
          gridFits: grids.every(el => el.scrollWidth <= el.clientWidth + 1),
          minInputWidth: Math.min(...[...form.querySelectorAll("input")].map(el => el.getBoundingClientRect().width)),
          buttonHeight: button.getBoundingClientRect().height,
          fontSize: parseFloat(style.fontSize),
          buttonPadding: parseFloat(style.paddingBlockStart),
        };
      });
      // The app's max-width keeps the one-third Scenario Input card narrow
      // even on very wide monitors. Use full-width fields within that card.
      const tablet = width >= 768 && width < 1024;
      const ratioColumns = width >= 640 && width < 1024 ? 2 : 1;
      const programColumns = width >= 1280 ? 4 : width >= 640 ? 2 : 1;
      assert.deepEqual(metrics.columns, [tablet ? 2 : 1, tablet ? 2 : 1, tablet ? 3 : 1, ratioColumns, programColumns],
        "Quote grid columns at " + width);
      assert.ok(metrics.gridFits, "Nested Quote Desk grid overflow at " + width);
      assert.ok(metrics.minInputWidth >= 160, "Quote Desk inputs too narrow at " + width);
      assert.ok(metrics.buttonHeight >= 48, "Quote Desk submit touch target at " + width);
      assert.equal(metrics.fontSize, width >= 1280 ? 20 : 16);
      assert.equal(metrics.buttonPadding, width >= 1280 ? 32 : 16);
      await assertFits(page, width, "Quote Desk with synthetic program cards");
    } finally {
      await page.unroute(programsUrl, renderPrograms);
    }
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
  for (const width of [768, 1024, 1280, 1536]) {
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
      console.log(`Quote Desk standalone ${width}px: complete/incomplete inputs and sample program grid fit`);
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
    ["/api/campaigns","POST"],["/api/quote/loan-types","GET"],["/api/quotes/synthetic/approve","POST"],["/api/quote/compare-loan-types","POST"]]) {
    const response = await fetch(origin + path,{method, ...(method === "POST" ? {body:"synthetic fixture only"} : {})});
    assert.equal(response.status,503, `Unqualified ${method} ${path}`);
    assert.match(response.headers.get("cache-control"), /no-store/);
  }
  console.log("Unqualified data reads and mutations reject synthetic requests");
} finally {
  await browser?.close();
  child.kill();
}
