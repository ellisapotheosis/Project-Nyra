import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("one render component for home and retained cinematic URL; preview noindex",()=>{
 const home=source("../src/app/page.tsx"),preview=source("../src/app/cinematic/page.tsx");
 assert.match(home,/<CinematicExperience/);
 assert.match(preview,/<CinematicExperience/);
 assert.match(preview,/robots: \{ index: false, follow: true \}/);
 assert.match(home,/canonical: "https:\/\/projectnyra\.com\/"/);
});
test("only root and consolidated overview are advertised in sitemap",()=>{
 const sitemap=source("../src/app/sitemap.ts"),robots=source("../src/app/robots.ts");
 assert.deepEqual([...sitemap.matchAll(/url:"([^"]+)"/g)].map(a=>a[1]),["https://projectnyra.com/","https://projectnyra.com/3d/"]);
 assert.match(robots,/allow:"\/"/);
 assert.match(robots,/https:\/\/projectnyra\.com\/sitemap\.xml/);
});
