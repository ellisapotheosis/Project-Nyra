// Prebundle the single advanced-mode entry using the exact installed Wrangler.
// The Pages API rejected our raw module directory at its 25 MiB function limit.
// Never add the traced Next.js dependency tree to the public upload.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createRequire } from "node:module";
import { lstat, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { gzipSync } from "node:zlib";

const run = promisify(execFile);
const MiB = 1024 * 1024;
export function validateWorkerSize(bytes) {
  if (!bytes.length || bytes.length >= 24 * MiB) {
    throw new Error("Pages Worker exceeds the conservative 24 MiB uncompressed release budget");
  }
  return { uncompressed: bytes.length, gzip: gzipSync(bytes).length };
}

export async function compilePagesWorker(output, appDir) {
  const req = createRequire(join(appDir, "package.json"));
  const manifest = req.resolve("wrangler/package.json");
  const pkg = JSON.parse(await readFile(manifest, "utf8"));
  const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.wrangler;
  if (typeof bin !== "string") throw new Error("Installed Wrangler CLI not found");
  const cli = resolve(dirname(manifest), bin);
  // Run outside the repository so Wrangler cannot apply dashboard configuration
  // or discover a .wrangler/deploy/config.json override. Build only, no API key.
  const work = await mkdtemp(join(tmpdir(), "nyra-pages-compile-"));
  try {
    const bundle = join(work, "bundle");
    const env = Object.fromEntries(["PATH","HOME","USERPROFILE","SYSTEMROOT","WINDIR","TMP","TEMP","TMPDIR","LANG","LC_ALL"]
      .filter(key => process.env[key] != null).map(key => [key,process.env[key]]));
    Object.assign(env, { CI:"true", WRANGLER_SEND_METRICS:"false", WRANGLER_HIDE_BANNER:"true",
      XDG_CONFIG_HOME:join(work,"config"), XDG_CACHE_HOME:join(work,"cache") });
    await run(process.execPath, [cli, "pages", "functions", "build",
      "--build-output-directory", output, "--outdir", bundle,
      "--compatibility-date", "2026-03-06", "--compatibility-flags", "nodejs_compat"],
      { cwd: work, env, maxBuffer: 4*MiB });
    const entries = await readdir(bundle);
    const worker = join(bundle, "_worker.js");
    if (entries.length !== 1 || entries[0] !== "_worker.js" || !(await lstat(worker)).isFile()) {
      throw new Error("Expected one self-contained Pages worker; review additional compiled modules before deployment");
    }
    const bytes = await readFile(worker);
    const { uncompressed, gzip } = validateWorkerSize(bytes);
    await writeFile(join(output, "_worker.js"), bytes);
    console.log(`Pages Worker prebundle: ${uncompressed} bytes uncompressed, ${gzip} bytes gzip.`);
  } finally {
    // Remove only the uniquely-created temporary compiler output.
    await rm(work, { recursive: true, force: true });
  }
}
