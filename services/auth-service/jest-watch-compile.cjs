const { spawnSync } = require("node:child_process");
const { rmSync } = require("node:fs");
const { dirname, resolve } = require("node:path");

// Every invocation builds fresh test-only output, never deployed dist.
function compileTests() {
  const outDir = resolve(__dirname, ".auth-test-dist");
  rmSync(outDir, { recursive: true, force: true });
  const manifest = require.resolve("typescript/package.json");
  const { bin } = require(manifest);
  const result = spawnSync(process.execPath, [resolve(dirname(manifest), bin.tsc), "--outDir", outDir, "--noEmitOnError"], {
    cwd: __dirname,
    stdio: "inherit",
  });
  return result.status === 0 && !result.error;
}

// Jest calls globalSetup on each watch run. Throwing there wedges Jest 29
// watch mode, so the setup file rejects failed compilation before imports.
module.exports = () => {
  let ok = false;
  try {
    ok = compileTests();
  } catch (error) {
    console.error("Auth test build failed:", error.message);
  }
  process.env.NYRA_AUTH_WATCH_COMPILE_FAILED = ok ? "0" : "1";
  return ok;
};

if (require.main === module && !module.exports()) process.exitCode = 1;
