const { spawnSync } = require("node:child_process");
const { dirname, resolve } = require("node:path");

// Jest calls globalSetup on every watch run, not just at startup.
// Invoke the pinned compiler's Node entrypoint without a platform shell.
module.exports = () => {
  const manifest = require.resolve("typescript/package.json");
  const { bin } = require(manifest);
  const result = spawnSync(process.execPath, [resolve(dirname(manifest), bin.tsc)], {
    cwd: __dirname,
    stdio: "inherit",
  });
  // Throwing in globalSetup wedges Jest 29 watch mode. Make the suite's
  // setup file fail before importing stale output instead.
  process.env.NYRA_AUTH_WATCH_COMPILE_FAILED = result.status === 0 && !result.error ? "0" : "1";
};
