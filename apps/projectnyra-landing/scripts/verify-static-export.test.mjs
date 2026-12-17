import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { verifyExport } from "./verify-static-export.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "nyra-static-fixture-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "index.html"), "<html>Landing</html>");
  writeFileSync(join(root, "404.html"), "<html>Not found</html>");
  mkdirSync(join(root, "_next", "static"), { recursive: true });
  writeFileSync(join(root, "_next", "static", "app.js"), "console.log('fixture');");
  return root;
}

test("accepts static HTML and assets", (t) => verifyExport(fixture(t)));
test("rejects empty or missing output", (t) => {
  const root = fixture(t);
  assert.throws(() => verifyExport(join(root, "missing")));
  writeFileSync(join(root, "index.html"), "");
  assert.throws(() => verifyExport(root));
});
test("rejects file and folder variants of a Worker and Pages Functions", (t) => {
  for (const path of ["_worker.js", "functions", "_routes.json"]) {
    const root = fixture(t);
    if (path === "_worker.js") writeFileSync(join(root, path), "export default {}");
    else mkdirSync(join(root, path));
    assert.throws(() => verifyExport(root), /runtime/i);
  }
});
test("rejects symlinks inside the output directory", (t) => {
  const root = fixture(t);
  symlinkSync(join(root, "index.html"), join(root, "linked.html"));
  assert.throws(() => verifyExport(root), /symlink/i);
});
