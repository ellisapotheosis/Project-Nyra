const { execFileSync } = require("node:child_process");
const { dirname, resolve } = require("node:path");

// Jest calls globalSetup on every watch run, not just at startup.
// Invoke the pinned compiler's Node entrypoint without a platform shell.
module.exports = () => {
  const manifest = require.resolve("typescript/package.json");
  const { bin } = require(manifest);
  execFileSync(process.execPath, [resolve(dirname(manifest), bin.tsc)], {
    cwd: __dirname,
    stdio: "inherit",
  });
};
