import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const file=(p)=>readFileSync(new URL(p,import.meta.url),"utf8");
const home=file("../src/app/page.tsx"),scene=file("../src/components/RateRadarExperience.tsx"),css=file("../src/app/classic-landing.css");
test("existing content and contact retained, new scope is illustrative",()=>{
 assert.ok(home.includes("HUNT FOR THE RIGHT LOAN"));
 assert.ok(home.includes("tel:+19494499570"));
 assert.ok(home.includes("mailto:Ellisandersen@ratehunter.net"));
 assert.ok(home.includes("West Capital Lending"));
 assert.ok(home.includes("<RateRadarExperience />"));
 assert.ok(scene.includes("not a live rate feed or a quote"));
 assert.doesNotMatch(scene,/https?:\/\/|apiKey|secret|fetch\(/);
});
test("progressive enhancement, offscreen, motion, failure, keyboard and no-JS",()=>{
 assert.match(scene,/IntersectionObserver/);assert.match(scene,/visibilitychange/);assert.match(scene,/document.hidden/);
 assert.match(scene,/prefers-reduced-motion: reduce/);
 assert.match(scene,/if\(!eligible\|\|!enabled\|\|!seen/);
 assert.match(scene,/setPixelRatio\(Math.min\(window.devicePixelRatio\|\|1,1.5\)\)/);
 assert.match(scene,/webglcontextlost/);assert.match(scene,/forceContextLoss/);
 assert.match(scene,/aria-pressed=\{shown===i\} disabled=\{!hydrated\}/);
 assert.match(scene,/<noscript>/);assert.match(scene,/Static radar retained/);
 assert.match(css,/\.rh-radar-toggle:focus-visible/);
});
test("local radar GLB is under budget, self-contained, named 16-second clip, four states",()=>{
 const b=readFileSync(new URL("../public/visual/ratehunter-scenario-scan.glb",import.meta.url));
 assert.equal(b.toString("ascii",0,4),"glTF");assert.equal(b.readUInt32LE(8),b.length);assert.ok(b.length<2*1024*1024);
 const count=b.readUInt32LE(12);const j=JSON.parse(b.toString("utf8",20,20+count));
 assert.ok(j.buffers.every(a=>!("uri" in a)));assert.ok((j.images??[]).every(a=>!("uri" in a)));
 const c=j.animations.find(a=>a.name==="RATEHUNTER_SCENARIO_SCAN_16S");assert.ok(c);
 assert.equal(Math.max(...c.samplers.map(s=>j.accessors[s.input].max[0])),16);
 for(const n of ["PURCHASE","REFI","EQUITY","INVESTOR"])assert.ok(j.nodes.some(a=>a.name==="SCENARIO_"+n));
 const png=readFileSync(new URL("../public/visual/ratehunter-scenario-scan.webp",import.meta.url));
 assert.equal(png.toString("ascii",8,12),"WEBP");assert.ok(png.length<150000);
});

test("radar CTA uses the shared native-link indigo style without another shader",()=>{
 assert.match(scene,/<IndigoAction href="\/programs" className="rh-button" effect="radar">View loan programs<\/IndigoAction>/);
 assert.match(file("../src/components/IndigoAction.tsx"),/<a \{\.\.\.props\}/);
});

test("forced colors use static art and release the renderer instead of loading 3D",()=>{
 assert.match(scene,/forced-colors: active/);
 assert.match(scene,/const permitted=!reduced\.matches&&!forced\.matches/);
 assert.match(scene,/setMotion\(permitted\);setEligible\(permitted\)/);
 assert.match(scene,/if\(!permitted\)setEnabled\(false\)/);
 assert.match(scene,/forced\.addEventListener\("change",update\)/);
 assert.equal((scene.match(/forced\.removeEventListener\("change",update\)/g)||[]).length,2);
});
