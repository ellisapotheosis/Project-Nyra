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

function spatialFixture(t) {
  const root = fixture(t);
  mkdirSync(join(root, "3d"));
  writeFileSync(join(root,"sitemap.xml"),"<urlset><url><loc>https://projectnyra.com/</loc></url><url><loc>https://projectnyra.com/3d/</loc></url></urlset>");
  writeFileSync(join(root,"robots.txt"),"User-Agent: *\nAllow: /\nSitemap: https://projectnyra.com/sitemap.xml\n");
  mkdirSync(join(root, "cinematic","canon"),{recursive:true});
  mkdirSync(join(root, "_next", "static", "css"));
  writeFileSync(join(root, "_next", "static", "css", "app.css"), ".px-5{padding:1rem}.py-20{padding-block:5rem}.text-3xl{font-size:2rem}");
  writeFileSync(join(root, "index.html"), '<html><a href="/3d/">Spatial</a></html>');
  writeFileSync(join(root, "3d", "index.html"), '<html><a href="/">Classic</a><img src="/cinematic/canon/nyra-identity.webp" loading="eager" fetchpriority="high"><img src="/cinematic/canon/nyra-operational.webp" loading="eager"><img src="/cinematic/canon/nyra-eye.webp" loading="lazy"><img src="/cinematic/canon/nyra-turnaround.webp" loading="lazy"></html>');
  for (const file of ["nyra-identity.webp","nyra-operational.webp","nyra-eye.webp","nyra-turnaround.webp"]) writeFileSync(join(root,"cinematic","canon",file),"fixture");
  return root;
}

test("spatial builds require a separate HTML route and both navigation links", (t) => {
  assert.throws(() => verifyExport(fixture(t), { spatial: true }), /spatial|3d/i);
  const root = spatialFixture(t);
  verifyExport(root, { spatial: true });
  writeFileSync(join(root, "3d", "index.html"), "<html>No return link</html>");
  assert.throws(() => verifyExport(root, { spatial: true }), /cinematic/i);
});

test("a spatial export cannot publish with a missing portrait", (t) => {
  const root = spatialFixture(t);
  rmSync(join(root, "cinematic","canon", "nyra-eye.webp"));
  assert.throws(() => verifyExport(root, { spatial: true }), /nyra-eye\.webp/);
});


test("a spatial export rejects absent or uncompiled landing utility CSS", (t) => {
  const root = spatialFixture(t);
  const css = join(root, "_next", "static", "css", "app.css");
  writeFileSync(css, "@tailwind utilities;");
  assert.throws(() => verifyExport(root, { spatial: true }), /compiled landing utility CSS/);
  rmSync(css);
  assert.throws(() => verifyExport(root, { spatial: true }), /compiled landing utility CSS/);
});

test("spatial export rejects a lazy first visible portrait", (t) => {
  const root = spatialFixture(t);
  const page = join(root, "3d", "index.html");
  writeFileSync(page, '<html><a href="/">Classic</a><img src="/cinematic/canon/nyra-identity.webp" loading="lazy"><img src="/cinematic/canon/nyra-operational.webp" loading="eager"><img src="/cinematic/canon/nyra-eye.webp" loading="lazy"><img src="/cinematic/canon/nyra-turnaround.webp" loading="lazy"></html>');
  assert.throws(() => verifyExport(root, { spatial: true }), /portrait loading/i);
});

test("data attributes and quoted attribute text cannot masquerade as real image attributes", (t) => {
  const root = spatialFixture(t);
  const page = join(root, "3d", "index.html");
  for (const broken of [
    '<img data-src="/cinematic/canon/nyra-identity.webp" loading="eager">',
    '<img src="/cinematic/canon/nyra-identity.webp" data-loading="eager">',
    '<img title=\' src="/cinematic/canon/nyra-identity.webp" loading="eager"\'>',
  ]) {
    writeFileSync(page, `<html><a href="/">Classic</a>${broken}<img src="/cinematic/canon/nyra-operational.webp" loading="eager"><img src="/cinematic/canon/nyra-eye.webp" loading="lazy"><img src="/cinematic/canon/nyra-turnaround.webp" loading="lazy"></html>`);
    assert.throws(() => verifyExport(root, { spatial: true }), /portrait loading/i);
  }
});


test("sitemap cannot advertise the duplicate cinematic alias",(t)=>{
 const root=spatialFixture(t);
 writeFileSync(join(root,"sitemap.xml"),"<urlset><url><loc>https://projectnyra.com/cinematic/</loc></url></urlset>");
 assert.throws(()=>verifyExport(root,{spatial:true}),/sitemap/i);
});

test("robots must allow the canonical compatibility metadata to be discovered",(t)=>{
 const root=spatialFixture(t);
 writeFileSync(join(root,"robots.txt"),"User-Agent: *\nDisallow: /\nSitemap: https://projectnyra.com/sitemap.xml\n");
 assert.throws(()=>verifyExport(root,{spatial:true}),/sitemap|robots/i);
});
