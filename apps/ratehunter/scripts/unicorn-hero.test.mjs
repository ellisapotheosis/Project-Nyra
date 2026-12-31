import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(p)=>readFileSync(new URL(p,import.meta.url),"utf8");
const source=read("../src/components/RateHunterUnicornHero.tsx");
test("commercial scene is opt-in; no runtime import before eligibility",()=>{
 assert.match(source,/NEXT_PUBLIC_RATEHUNTER_UNICORN_HERO === "true"/);
 assert.ok(source.includes("if (!ENABLED || !root.current) return"));
 assert.ok(source.includes("if (!allowed || !visible || failed || Scene) return"));
 assert.ok(source.includes('import("unicornstudio/next")'));
 assert.doesNotMatch(source,/import UnicornScene from/);
});
test("decorative scene does not replace native hero and motion/graphics support is respected",()=>{
 assert.match(source,/aria-hidden="true"/);
 assert.match(source,/prefers-reduced-motion: reduce/);
 assert.match(source,/forced-colors: active/);
 assert.match(source,/webgl2/);assert.match(source,/WEBGL_lose_context/);
 assert.match(source,/IntersectionObserver/);assert.match(source,/document.hidden/);
 assert.match(source,/ENABLED && allowed && visible && !failed && Scene/);
 assert.match(source,/width="100%" height="100%"/);
 assert.ok(source.includes("scale={mobile ? 0.65 : 1}"));
 assert.ok(source.includes("fps={30}"));
 assert.match(source,/12000/);assert.match(source,/onError/);
 assert.match(source,/webglcontextlost/);
 assert.ok(source.includes("observer?.disconnect"));
 assert.ok(!source.includes("localStorage")&&!source.includes("sessionStorage")&&!source.includes("fetch(")&&!source.includes("new Worker("));
});

test("use latest authored scene and preserve its original variable defaults",()=>{
 assert.match(source,/const PROJECT_ID = "2PqPrYgE6HOsT7LXZ2FP"/);
 assert.doesNotMatch(source,/variables=|const VARIABLES|production=\{true\}/);
});
