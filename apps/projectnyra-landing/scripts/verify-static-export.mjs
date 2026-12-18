import { lstatSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function verifyExport(root) {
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
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  verifyExport(resolve(process.argv[2] ?? "out"));
  console.log("Verified a static Pages export without a Worker or Functions");
}
