import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const css=readFileSync(new URL("./cinematic.module.css",import.meta.url),"utf8");
const present=token=>css.includes("#"+token)||(/^([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3$/.test(token)&&css.includes("#"+token[0]+token[2]+token[4]));
const linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
function luminance(hex){const [r,g,b]=hex.match(/../g).map(x=>linear(parseInt(x,16)/255));return .2126*r+.7152*g+.0722*b;}
const contrast=(fg,bg)=>(Math.max(luminance(fg),luminance(bg))+.05)/(Math.min(luminance(fg),luminance(bg))+.05);
test("key text and controls meet WCAG AA normal-text contrast against their bounded dark surfaces",()=>{
  const cases=[
    ["title","f4f1fb","241434"],["hero body","d1cadd","241434"],["kicker","c5b2ff","241434"],
    ["muted note","b9b3ca","241434"],["gradient title dark end","bba6ff","241434"],
    ["primary CTA","1c1534","e1d8ff"],["secondary CTA","f4f0fc","181321"],
    ["chapter text","d0c7df","152039"],["stage note","b4abc5","0c0b14"],
    ["signal button","cfc2ea","11101c"],["selected signal","ffffff","432b6b"],
    ["signal header","c6b2ff","171327"],["signal readout","f2edfc","171327"],
    ["signal labels","b4a4d8","171327"],["chapter link","c8b4ff","152039"],
    ["keyboard focus outline","80e9f4","432b6b"]
  ];
  for(const [name,fg,bg] of cases){assert.ok(present(fg)&&present(bg),`${name}: palette changed, reevaluate contrast`);const ratio=contrast(fg,bg);assert.ok(ratio>=4.5,`${name}: contrast ${ratio.toFixed(2)}`);}
});
