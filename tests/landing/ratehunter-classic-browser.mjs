import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cp } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";

const app = resolve("apps/ratehunter");
const runner = resolve(app, ".next/standalone/apps/ratehunter");
const origin = "http://127.0.0.1:3027";
await cp(resolve(app, "public"), resolve(runner, "public"), { recursive: true });
await cp(resolve(app, ".next/static"), resolve(runner, ".next/static"), { recursive: true });
const child = spawn(process.execPath, [resolve(runner, "server.js")], {
  cwd: runner,
  env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production",
    HOSTNAME: "127.0.0.1", PORT: "3027", NEXT_TELEMETRY_DISABLED: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.resume();
child.stderr.resume();

const unsupported = /Client Reviews|Average Savings|Lenders Shopped|500\+\s*lenders|15.21 day standard|Best rate & terms|0\.75% lower|Saved us \$8k|best mortgage rates since/i;
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (child.exitCode !== null) throw new Error("Standalone RateHunter fixture exited");
    try {
      const response = await fetch(origin + "/", { signal: AbortSignal.timeout(1000) });
      if (response.ok) {
        const html = await response.text();
        assert.doesNotMatch(html, unsupported, "Unverified claims in server HTML");
        assert.match(html, /What to have ready for a first call/);
        assert.match(html, /tel:\+19494499570/);
        assert.match(html, /mailto:Ellisandersen@ratehunter\.net/);
        ready = true;
        break;
      }
    } catch (error) {
      if (error instanceof assert.AssertionError) throw error;
    }
    await delay(500);
  }
  assert.ok(ready, "Standalone RateHunter fixture did not become ready");
  browser = await chromium.launch(process.env.NYRA_SMOKE_CHROMIUM ? { executablePath: process.env.NYRA_SMOKE_CHROMIUM } : {});
  for (const width of [320, 390, 1440]) {
    for (const javaScriptEnabled of [false, true]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", javaScriptEnabled });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        const failedAssets = [];
        const localAsset = request => request.url().startsWith(origin + "/_next/static/") && (request.resourceType() === "stylesheet" || (javaScriptEnabled && request.resourceType() === "script"));
        page.on("requestfailed", request => { if (localAsset(request)) failedAssets.push(request.url()); });
        page.on("response", response => { if (localAsset(response.request()) && response.status() >= 400) failedAssets.push(response.url()); });
        await context.route("**/*", route => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort());
        await page.goto(origin + "/", { waitUntil: "networkidle" });
        await expect(page.locator("canvas")).toHaveCount(0);
        await expect(page.locator(".nyra-dot-grid")).toHaveCount(0);
        await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
        const logo = page.locator(".rh-footer-brand img");
        await expect(page.locator(".rh-brand")).toHaveText("RATEHUNTER");
        const portrait = page.locator(".rh-portrait img");
        await expect(logo).toHaveJSProperty("complete", true);
        await expect(portrait).toHaveJSProperty("complete", true);
        assert.ok(await logo.evaluate(el => el.naturalWidth > 0), "Logo did not decode");
        assert.ok(await portrait.evaluate(el => el.naturalWidth > 0), "Portrait did not decode");
        for (const number of await page.locator(".rh-index").all()) {
          assert.equal(await number.evaluate(el => getComputedStyle(el).whiteSpace), "nowrap", "Conversation number may wrap");
        }
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("HUNT FOR THE RIGHT LOAN");
        const firstCall = page.getByRole("region", { name: "What to have ready for a first call" });
        await expect(firstCall).toBeVisible();
        await expect(firstCall.getByRole("listitem")).toHaveCount(4);
        for (const title of ["Your goal", "Property location", "Approximate amount", "Your timing"]) {
          await expect(firstCall.getByRole("heading", { name: title, exact: true })).toBeVisible();
        }
        await expect(firstCall.getByRole("link", { name: "Call Ellis", exact: true })).toHaveAttribute("href", "tel:+19494499570");
        await expect(page.locator("#quote").getByRole("link", { name: "Email Ellis" })).toHaveAttribute("href", "mailto:Ellisandersen@ratehunter.net");
        const privacy = page.locator("#quote").getByText(/do not send loan documents/);
        await expect(privacy).toBeVisible();
        const keyContent = [
          page.getByRole("heading", { level: 1 }), firstCall, privacy,
          ...await page.locator(".rh-topics h2, .rh-topics p, .rh-services h3, .rh-services p, .rh-steps h3, .rh-steps p, .rh-checklist h3, .rh-checklist p, .rh-footer a").all(),
          page.getByRole("heading", { name: "Mortgage Solutions" }),
          page.getByRole("heading", { name: "The RateHunter Process" }),
        ];
        for (const element of keyContent) {
          assert.equal(await element.evaluate(el => {
            for (let node = el; node; node = node.parentElement) {
              const style = getComputedStyle(node);
              if (Number(style.opacity) === 0 || style.visibility === "hidden" || style.display === "none") return false;
            }
            return true;
          }), true, "Essential content hidden");
        }
        const text = await page.locator("body").innerText();
        assert.doesNotMatch(text, unsupported, "Unverified claim after rendering");
        await expect(page.locator("form")).toHaveCount(0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), "Page overflow");
        const exploreLoanOptions = page.getByRole("link", { name: "Explore loan options", exact: true });
        await exploreLoanOptions.focus();
        await expect(exploreLoanOptions).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(origin + "/#services");
        if (javaScriptEnabled) {
          await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Services" })).toHaveAttribute("aria-current", "location");
        }
        await expect(page.getByRole("heading", { name: "Mortgage Solutions" })).toBeVisible();
        // The resource directories must only link to existing public routes,
        // and never imply that unpublished cards are available articles.
        const checkResource = async (path, heading) => {
          assert.equal((await page.goto(origin + path, {waitUntil:"networkidle"}))?.status(), 200);
          await expect(page.getByRole("heading",{level:1})).toHaveText(heading);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1), path+" overflow");
          assert.doesNotMatch(await page.locator("body").innerText(), unsupported);
          assert.ok(await page.getByRole("link",{name:"Contact Ellis",exact:true}).first().isVisible());
          assert.equal(await page.getByRole("link",{name:"Contact Ellis",exact:true}).first().getAttribute("href"),"/#quote");
        };
        await checkResource("/programs","Loan programs to explore");
        await expect(page.locator("article")).toHaveCount(73);
        assert.equal(await page.locator('a[href^="/programs/"]').count(),0);
        if (javaScriptEnabled) {
          await page.getByRole("textbox",{name:"Search loan topics"}).fill("Conventional Purchase");
          await expect(page.locator("article")).toHaveCount(1);
          await page.getByRole("textbox",{name:"Search loan topics"}).fill("");
          await page.getByRole("button",{name:"Refinance",exact:true}).click();
          await expect(page.locator("article")).toHaveCount(15);
        }
        await checkResource("/blog","Mortgage education hub");
        await expect(page.locator("article")).toHaveCount(10);
        await expect(page.getByText(/Guide not yet published/)).toHaveCount(9);
        const detailLinks=await page.locator('a[href^="/blog/"]').evaluateAll(links=>links.map(link=>link.getAttribute("href")));
        assert.deepEqual(detailLinks,["/blog/conventional-purchase-guide"]);
        if (javaScriptEnabled) {
          await page.getByRole("textbox",{name:"Search mortgage topics"}).fill("VA loan options");
          await expect(page.locator("article")).toHaveCount(1);
        }
        await checkResource("/blog/conventional-purchase-guide","Conventional mortgages: down payment and comparing costs");
        await expect(page.getByRole("link",{name:"Compare and negotiate Loan Estimates"})).toHaveAttribute("href","https://www.consumerfinance.gov/owning-a-home/compare/compare-loan-estimates/");
        await page.getByRole("link",{name:"Contact Ellis",exact:true}).first().focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(origin + "/#quote");
        await expect(page.locator("#quote").getByRole("link",{name:"Email Ellis"})).toBeVisible();
        assert.deepEqual(errors, [], "Unexpected browser errors");
        assert.deepEqual(failedAssets, [], "Failed same-origin script or stylesheet");
        if (process.env.NYRA_SMOKE_SCREENSHOTS) {
          await page.goto(origin + "/", { waitUntil: "networkidle" });
          await page.screenshot({ path: resolve(process.env.NYRA_SMOKE_SCREENSHOTS, "ratehunter-" + width + "-" + (javaScriptEnabled ? "js" : "static") + ".png"), fullPage: true });
        }
        console.log("RateHunter classic " + width + "px, JS " + (javaScriptEnabled ? "on" : "off") + ": trust copy, visible contact, keyboard and layout passed");
      } finally { await context.close(); }
    }
  }
} finally {
  if (browser) await browser.close();
  child.kill();
}
