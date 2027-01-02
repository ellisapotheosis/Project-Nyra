import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(p)=>readFileSync(new URL(p,import.meta.url),"utf8");
const code=read("../src/components/IndigoAction.tsx");
const styles=read("../src/components/indigo-action.module.css");
test("native link survives hydration and WebGL, reduced-motion and forced-colors alternatives",()=>{
 assert.match(code,/<a \{\.\.\.props\}/);
 assert.doesNotMatch(code,/preventDefault\(\).*onPointerDown/);
 assert.match(code,/prefers-reduced-motion: reduce/);
 assert.match(styles,/forced-colors:active/);
 assert.match(styles,/prefers-reduced-motion:reduce/);
 assert.match(code,/data-ready="false"/);
 assert.match(code,/aria-hidden="true"/);
});
test("shader starts only while hovered, visible and eligible, and disposes resources",()=>{
 assert.match(code,/hover&&visible&&!document.hidden&&!reduced.matches&&fine.matches&&!forced.matches/);
 assert.match(code,/matchMedia\("\(forced-colors: active\)"\)/);
 assert.match(code,/forced\.addEventListener\("change",sync\)/);
 assert.match(code,/forced\.removeEventListener\("change",sync\)/);
 assert.match(code,/pointerenter/);
 assert.match(code,/pointerleave/);
 assert.match(code,/IntersectionObserver/);
 assert.match(code,/powerPreference:"low-power"/);
 assert.match(code,/Math.min\(window.devicePixelRatio\|\|1,1.25\)/);
 assert.match(code,/cancelAnimationFrame/);
 assert.match(code,/function flash[\s\S]*?forced-colors: active/);
 assert.match(code,/if\(!canRun\(\)\|\|!gl\|\|!program\)\{halt\(\);return;\}/);
 assert.match(code,/webglcontextlost/);
 assert.match(code,/deleteProgram/);
 assert.match(code,/WEBGL_lose_context/);
 assert.doesNotMatch(code,/fetch\(|https?:\/\/|new Worker\(/);
});
test("indigo palette, keyboard-safe ripple and three distinct effects",()=>{
 assert.match(styles,/data-prism="oil"/);assert.match(styles,/data-prism="radar"/);assert.match(styles,/data-prism="mercury"/);
 assert.match(styles,/focus-visible/);assert.match(code,/e.key==="Enter"/);
 assert.match(styles,/#fbfaff/);assert.match(styles,/#a9afff/);
});
