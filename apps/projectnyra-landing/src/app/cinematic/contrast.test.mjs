import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const css=readFileSync(new URL("./cinematic.module.css",import.meta.url),"utf8")+readFileSync(new URL("../../components/indigo-action.module.css",import.meta.url),"utf8");
const present=token=>css.includes("#"+token)||(/^([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3$/.test(token)&&css.includes("#"+token[0]+token[2]+token[4]));
const linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
function luminance(hex){const [r,g,b]=hex.match(/../g).map(x=>linear(parseInt(x,16)/255));return .2126*r+.7152*g+.0722*b;}
const contrast=(fg,bg)=>(Math.max(luminance(fg),luminance(bg))+.05)/(Math.min(luminance(fg),luminance(bg))+.05);
test("key text and controls meet WCAG AA normal-text contrast against their bounded dark surfaces",()=>{
  const cases=[
    ["title","f4f1fb","1e1746"],["hero body","d1cadd","1e1746"],["kicker","c5b2ff","1e1746"],
    ["muted note","b9b3ca","1e1746"],["gradient title dark end","a7acff","1e1746"],
    ["plain primary CTA","1c1534","e1d8ff"],["plain secondary CTA","f4f0fc","181321"],
    ["oil fallback brightest declared fill","fbfaff","5945a0"],["radar fallback","fbfaff","100d23"],["mercury fallback","fbfaff","35305c"],
    ["chapter text","d0c7df","121b35"],["stage note","b4abc5","0c0b14"],
    ["signal button","cfc2ea","11101c"],["selected signal","ffffff","29265d"],
    ["signal header","c6b2ff","171327"],["signal readout","f2edfc","171327"],
    ["signal labels","b4a4d8","171327"],["chapter link","c8b4ff","121b35"],
    ["keyboard focus outline","a7ccff","29265d"]
  ];
  for(const [name,fg,bg] of cases){assert.ok(present(fg)&&present(bg),`${name}: palette changed, reevaluate contrast`);const ratio=contrast(fg,bg);assert.ok(ratio>=4.5,`${name}: contrast ${ratio.toFixed(2)}`);}
});
