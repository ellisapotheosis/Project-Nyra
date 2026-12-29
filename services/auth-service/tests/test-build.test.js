const { execFileSync } = require("node:child_process");
const { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, renameSync, existsSync, readFileSync, symlinkSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");

test("each test build discards removed sources and preserves production output", () => {
  const fixture = mkdtempSync(join(tmpdir(), "nyra-auth-test-build-"));
  try {
    mkdirSync(join(fixture, "src"));
    mkdirSync(join(fixture, "dist"));
    writeFileSync(join(fixture, "dist", "production-sentinel.js"), "unchanged");
    writeFileSync(join(fixture, "tsconfig.json"), JSON.stringify({
      compilerOptions: { rootDir: "src", outDir: "dist", target: "ES2022", module: "node16", types: [], skipLibCheck: true },
      include: ["src/**/*.ts"],
    }));
    symlinkSync(resolve(__dirname, "../node_modules"), join(fixture, "node_modules"), "junction");
    copyFileSync(resolve(__dirname, "../jest-watch-compile.cjs"), join(fixture, "jest-watch-compile.cjs"));
    writeFileSync(join(fixture, "src", "stale.ts"), "export const value = 17;");
    const build = () => execFileSync(process.execPath, [join(fixture, "jest-watch-compile.cjs")], { cwd: fixture });
    build();
    expect(existsSync(join(fixture, ".auth-test-dist", "stale.js"))).toBe(true);
    renameSync(join(fixture, "src", "stale.ts"), join(fixture, "src", "current.ts"));
    const watchBuild = () => execFileSync(process.execPath, [
      "-e", "require(process.argv[1])(); require(process.argv[2]);",
      join(fixture, "jest-watch-compile.cjs"), join(fixture, "jest-watch-guard.cjs"),
    ], { cwd: fixture, stdio: "pipe" });
    copyFileSync(resolve(__dirname, "../jest-watch-guard.cjs"), join(fixture, "jest-watch-guard.cjs"));
    watchBuild();
    expect(existsSync(join(fixture, ".auth-test-dist", "stale.js"))).toBe(false);
    expect(existsSync(join(fixture, ".auth-test-dist", "current.js"))).toBe(true);
    expect(readFileSync(join(fixture, "dist", "production-sentinel.js"), "utf8")).toBe("unchanged");
    expect(existsSync(join(fixture, "dist", "current.js"))).toBe(false);
    // A compiler error must fail closed without loading the previous output.
    writeFileSync(join(fixture, "src", "current.ts"), "export const value: number = 'invalid';");
    expect(watchBuild).toThrow();
    expect(existsSync(join(fixture, ".auth-test-dist", "current.js"))).toBe(false);
    writeFileSync(join(fixture, "src", "current.ts"), "export const value = 18;");
    watchBuild();
    expect(require(join(fixture, ".auth-test-dist", "current.js")).value).toBe(18);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
}, 30000);
