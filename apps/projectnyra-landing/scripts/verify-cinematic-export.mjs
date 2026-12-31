import assert from "node:assert/strict";
import {readFileSync,statSync} from "node:fs";
import {resolve,join} from "node:path";
const root=resolve(process.argv[2]??"out");
const html=readFileSync(join(root,"index.html"),"utf8");
const legacy=readFileSync(join(root,"cinematic/index.html"),"utf8");
assert.match(html,/Reality is a protocol/);
assert.match(html,/Concept stills, not a rigged 3D character/);
for(const chapter of ["awaken","capture","orchestrate","govern","command"])assert.ok(html.includes('id="'+chapter+'"'));
assert.match(legacy, /<meta name="robots" content="noindex, follow"\/>/);
assert.match(html, /<meta name="robots" content="index, follow"\/>/);
assert.match(html, /<link rel="canonical" href="https:\/\/projectnyra.com\/"\/>/);
assert.match(legacy, /<link rel="canonical" href="https:\/\/projectnyra.com\/"\/>/);
for(const [path,budget] of [["cinematic/override-storyboard.webp",300000],["cinematic/nyra-command-deck.glb",2*1024*1024],["cinematic/canon/nyra-identity.webp",150000],["cinematic/canon/nyra-operational.webp",150000],["cinematic/canon/nyra-eye.webp",100000],["cinematic/canon/nyra-turnaround.webp",350000]]){
  const size=statSync(join(root,path)).size;assert.ok(size>100&&size<budget);
}
console.log("Cinematic export has a complete no-JS storyboard and embedded assets");

