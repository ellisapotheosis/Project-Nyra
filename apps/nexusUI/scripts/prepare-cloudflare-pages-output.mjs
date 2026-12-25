import { cp, lstat, mkdir, mkdtemp, readdir, readFile, realpath, rename, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compilePagesWorker, validateWorkerSize } from "../../../scripts/infra/compile-pages-worker.mjs";

const workerModules = [
  ".build", "cloudflare", "cloudflare-templates", "middleware",
  "server-functions", "dynamodb-provider", "cache",
];

async function inspectTree(root, path, allowInternalLinks) {
  const stat = await lstat(path);
  if (stat.isSymbolicLink()) {
    if (!allowInternalLinks) throw new Error("Public asset symlink is forbidden");
    const target = relative(root, await realpath(path));
    if (target.startsWith("..") || !workerModules.includes(target.split("/")[0])) {
      throw new Error("Worker symlink leaves its private module tree");
    }
    return;
  }
  if (stat.isDirectory()) {
    for (const entry of await readdir(path)) {
      await inspectTree(root, join(path, entry), allowInternalLinks);
    }
  } else if (!stat.isFile()) {
    throw new Error("Unexpected non-file in Pages artifact");
  }
}

export async function preparePagesOutput(openNextDir, compile = compilePagesWorker) {
  const root = await realpath(openNextDir);
  const assets = join(root, "assets");
  const entries = await readdir(assets);
  // This app has no additional public files. Review new public paths rather
  // than implicitly publishing arbitrary OpenNext build output.
  if (entries.some((entry) => !["_next", "BUILD_ID"].includes(entry))) {
    throw new Error("Unexpected public assets; review the Pages allowlist");
  }
  const nextEntries = await readdir(join(assets, "_next"));
  if (nextEntries.some((entry) => entry !== "static")) {
    throw new Error("Unexpected _next public asset tree");
  }
  await inspectTree(root, assets, false);
  const css = join(assets, "_next", "static", "css");
  const stylesheets = (await readdir(css)).filter((name) => name.endsWith(".css"));
  if (!stylesheets.length) throw new Error("Missing compiled Nexus stylesheet");
  const combined = (await Promise.all(stylesheets.map((name) => readFile(join(css, name), "utf8")))).join("\n");
  if (!combined.includes(".min-h-screen") || !combined.includes(".rounded-xl") || /@tailwind\s+utilities/.test(combined)) {
    throw new Error("Missing compiled Nexus Tailwind utilities");
  }
  for (const name of workerModules) await inspectTree(root, join(root, name), true);
  const worker = join(root, "worker.js");
  await inspectTree(root, worker, false);

  // Fresh generated subdirectory: do not replace existing deployment output.
  const output = join(root, "pages");
  await mkdir(output);
  for (const name of entries) await cp(join(assets, name), join(output, name), { recursive: true });
  // This staging entry references the raw, private tree outside the upload
  // root. Wrangler compiles its import graph into a portable single module,
  // rather than enumerating and uploading every traced Node.js JS file.
  await writeFile(join(output, "_worker.js"), `import worker from "../worker.js";
export * from "../worker.js";
export default {
  fetch(request, env, ctx) {
    let pathname;
    try { pathname = decodeURIComponent(new URL(request.url).pathname); }
    catch { return new Response("Not found", { status: 404 }); }
    if (pathname === "/_worker.js" || pathname.startsWith("/_worker.js/") ||
        pathname === "/_routes.json" || pathname === "/worker.js") {
      return new Response("Not found", { status: 404 });
    }
    if (pathname.startsWith("/_next/static/")) return env.ASSETS.fetch(request);
    return worker.fetch(request, env, ctx);
  }
};
`);
  await writeFile(join(output, "_routes.json"), JSON.stringify({
    version: 1, include: ["/*"], exclude: ["/_next/static/*"],
  }));
  await compile(output, dirname(root));
  const compiled = join(output, "_worker.js");
  if (!(await lstat(compiled)).isFile()) throw new Error("Expected a single compiled Pages Worker");
  validateWorkerSize(await readFile(compiled));
  return output;
}

export async function promotePagesOutput(openNextDir, compile = compilePagesWorker) {
  const root = await realpath(openNextDir);
  await preparePagesOutput(root, compile);
  // Preserve the existing dashboard output directory (.open-next). Move
  // the generated raw adapter tree out of that public root before promotion.
  const archiveRoot = join(dirname(root), ".wrangler");
  await mkdir(archiveRoot, { recursive: true });
  if ((await lstat(archiveRoot)).isSymbolicLink()) throw new Error("Archive path is a symlink");
  const archive = await mkdtemp(join(archiveRoot, "nyra-open-next-build-"));
  const raw = join(archive, "source");
  await rename(root, raw);
  try {
    await rename(join(raw, "pages"), root);
  } catch (error) {
    // Restore the generated source path on a failed promotion; never leave
    // partly populated output or quietly report a deployable build.
    await rename(raw, root);
    throw error;
  }
  return root;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const output = await promotePagesOutput(resolve(".open-next"));
  console.log("Prepared Nexus Pages artifact with compiled public assets and a compact isolated Worker:", output);
}
