import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { preparePagesOutput, promotePagesOutput } from "./prepare-cloudflare-pages-output.mjs";
import { validateWorkerSize } from "../../../scripts/infra/compile-pages-worker.mjs";

// The fixture exercises the wrapper contract without invoking Wrangler. The
// hosted full build and actual Pages preview exercise the real compiler.
async function fixtureCompiler(output) {
  const entry = join(output, "_worker.js");
  const code = await readFile(entry, "utf8");
  assert.match(code, /import worker from "\.\.\/worker\.js"/);
  await writeFile(entry, code.replace('import worker from "../worker.js";',
    'const worker = { fetch(){ return new Response("worker"); } };')
    .replace('export * from "../worker.js";', ""));
}


async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "nyra-nexus-pages-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "assets/_next/static/css"), { recursive: true });
  await writeFile(join(root, "assets/_next/static/css/app.css"), ".min-h-screen{min-height:100vh}.rounded-xl{border-radius:1rem}");
  await writeFile(join(root, "assets/BUILD_ID"), "fixture");
  await writeFile(join(root, "worker.js"), 'export default { fetch(){ return new Response("worker"); } };');
  for (const name of [".build", "cloudflare", "cloudflare-templates", "middleware", "server-functions", "dynamodb-provider", "cache"]) {
    await mkdir(join(root, name));
    await writeFile(join(root, name, "fixture.js"), "export default 1;");
  }
  return root;
}

test("Pages root serves hashed CSS at Next's real URL and contains no raw server directories", async (t) => {
  const root = await fixture(t);
  const output = await preparePagesOutput(root, fixtureCompiler);
  assert.deepEqual((await readdir(output)).sort(), ["BUILD_ID", "_next", "_routes.json", "_worker.js"]);
  assert.match(await readFile(join(output, "_next/static/css/app.css"), "utf8"), /\.rounded-xl/);
  assert.ok((await readFile(join(output, "_worker.js"), "utf8")).includes("const worker"));
  await assert.rejects(readdir(join(output, "server-functions")), /ENOENT/);
  const routes = JSON.parse(await readFile(join(output, "_routes.json"), "utf8"));
  assert.deepEqual(routes, { version: 1, include: ["/*"], exclude: ["/_next/static/*"] });
  const { default: worker } = await import(pathToFileURL(join(output, "_worker.js")));
  const env = { ASSETS: { fetch: () => new Response("css") } };
  assert.equal(await (await worker.fetch(new Request("https://fixture.invalid/_next/static/css/app.css"), env, {})).text(), "css");
  assert.equal((await worker.fetch(new Request("https://fixture.invalid/_worker.js/index.js"), env, {})).status, 404);
  assert.equal((await worker.fetch(new Request("https://fixture.invalid/%5fworker.js/index.js"), env, {})).status, 404);
  assert.equal(await (await worker.fetch(new Request("https://fixture.invalid/api/status"), env, {})).text(), "worker");
  await assert.rejects(preparePagesOutput(root, fixtureCompiler), /EEXIST/);
});

test("rejects missing utility CSS rather than publishing an unstyled app", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "assets/_next/static/css/app.css"), "@tailwind utilities;");
  await assert.rejects(preparePagesOutput(root, fixtureCompiler), /compiled Nexus Tailwind/);
});

test("rejects unexpected public paths and public asset symlinks", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "assets/private-config.json"), "{}");
  await assert.rejects(preparePagesOutput(root, fixtureCompiler), /public assets/);
  const second = await fixture(t);
  await symlink(join(second, "worker.js"), join(second, "assets/_next/static/css/unsafe.js"));
  await assert.rejects(preparePagesOutput(second, fixtureCompiler), /Public asset symlink/);
});

test("rejects a worker symlink pointing outside its private module tree", async (t) => {
  const root = await fixture(t);
  await symlink(join(root, "assets/BUILD_ID"), join(root, "server-functions/unsafe"));
  await assert.rejects(preparePagesOutput(root, fixtureCompiler), /leaves its private module tree/);
});

test("an oversized generated Worker cannot become deployable", async (t) => {
  const root = await fixture(t);
  assert.throws(() => validateWorkerSize(Buffer.alloc(24 * 1024 * 1024)), /budget/);
  await assert.rejects(preparePagesOutput(root, output =>
    writeFile(join(output, "_worker.js"), Buffer.alloc(24 * 1024 * 1024))), /budget/);
});

test("the unchanged dashboard deploy path contains only the verified Pages artifact", async (t) => {
  const container = await mkdtemp(join(tmpdir(), "nyra-nexus-promote-"));
  t.after(() => rm(container, { recursive: true, force: true }));
  const source = await fixture(t);
  const { rename } = await import("node:fs/promises");
  const root = join(container, ".open-next");
  await rename(source, root);
  const promoted = await promotePagesOutput(root, fixtureCompiler);
  assert.equal(promoted, root);
  assert.deepEqual((await readdir(root)).sort(), ["BUILD_ID", "_next", "_routes.json", "_worker.js"]);
  assert.match(await readFile(join(root, "_next/static/css/app.css"), "utf8"), /rounded-xl/);
  const archives = await readdir(join(container, ".wrangler"));
  assert.equal(archives.length, 1);
  assert.ok((await readdir(join(container, ".wrangler", archives[0], "source"))).includes("server-functions"));
});
