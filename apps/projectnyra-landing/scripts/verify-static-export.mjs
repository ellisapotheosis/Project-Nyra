import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function verifyExport(root, { spatial = false } = {}) {
  for (const required of ["index.html", "404.html"]) {
    const stat = lstatSync(join(root, required));
    if (!stat.isFile() || stat.size === 0) throw new Error(`Missing static HTML: ${required}`);
  }
  const staticDir = join(root, "_next", "static");
  if (!lstatSync(staticDir).isDirectory() || !readdirSync(staticDir).length) {
    throw new Error("Missing Next.js static assets");
  }
  function inspect(dir) {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (item.isSymbolicLink()) throw new Error("Unexpected symlink in static export");
      if (["_worker.js", "functions", "_routes.json", "_middleware.js"].includes(item.name)) {
        throw new Error(`Forbidden runtime entry in static export: ${item.name}`);
      }
      if (item.isDirectory()) inspect(join(dir, item.name));
      else if (!item.isFile()) throw new Error("Unexpected non-file in static export");
    }
  }
  inspect(root);
  if (!spatial) return;
  const route = join(root, "3d", "index.html");
  let spatialHtml;
  try {
    spatialHtml = readFileSync(route, "utf8");
  } catch {
    throw new Error("Missing spatial HTML: 3d/index.html");
  }
  const classicHtml = readFileSync(join(root, "index.html"), "utf8");
  if (!/<a\b[^>]*\bhref=["']\/3d\/?["']/i.test(classicHtml)) {
    throw new Error("Missing link to the workflow overview from the cinematic landing");
  }
  if (!/<a\b[^>]*\bhref=["']\/["']/i.test(spatialHtml)) {
    throw new Error("Missing return link to the cinematic landing");
  }
  const sitemap=readFileSync(join(root,"sitemap.xml"),"utf8"),robots=readFileSync(join(root,"robots.txt"),"utf8");
  const listings=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([,url])=>url);
  if(JSON.stringify(listings)!==JSON.stringify(["https://projectnyra.com/","https://projectnyra.com/3d/"])||
    !/Sitemap:\s*https:\/\/projectnyra\.com\/sitemap\.xml/i.test(robots)||
    /^Disallow:\s*\/\s*$/mi.test(robots))throw new Error("Unexpected public sitemap or robots coverage");
  const portraits=["nyra-identity.webp","nyra-operational.webp","nyra-eye.webp","nyra-turnaround.webp"];
  for (let index = 1; index <= portraits.length; index++) {
    const file = join("cinematic","canon",portraits[index-1]);
    const stat = lstatSync(join(root, file), { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size === 0) throw new Error(`Missing spatial portrait: ${file}`);
    // Parse attributes as tokens, including quoted values. Data attributes or
    // text inside another attribute cannot satisfy the real src/loading check.
    const attributes = [...spatialHtml.matchAll(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)]
      .map(([tag]) => new Map([...tag.matchAll(/\s+([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)]
        .map(([, name, double, single, bare]) => [name.toLowerCase(), double ?? single ?? bare ?? ""])))
      .find((attrs) => attrs.get("src") === `/cinematic/canon/${portraits[index-1]}`);
    const loading = index <= 2 ? "eager" : "lazy";
    if (!attributes || attributes.get("loading") !== loading) {
      throw new Error(`Unexpected spatial portrait loading for ${portraits[index-1]}; expected ${loading}`);
    }
  }
  const cssDir = join(staticDir, "css");
  const compiledCss = lstatSync(cssDir, { throwIfNoEntry: false })?.isDirectory()
    ? readdirSync(cssDir).filter((file) => file.endsWith(".css")).map((file) => readFileSync(join(cssDir, file), "utf8")).join("\n")
    : "";
  if (/@tailwind\s+utilities/.test(compiledCss) || ![".px-5", ".py-20", ".text-3xl"].every((selector) => compiledCss.includes(selector))) {
    throw new Error("Missing compiled landing utility CSS; check Tailwind PostCSS configuration");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const output = args.find((arg) => arg !== "--spatial") ?? "out";
  verifyExport(resolve(output), { spatial: args.includes("--spatial") });
  console.log("Verified a static Pages export without a Worker or Functions");
}
