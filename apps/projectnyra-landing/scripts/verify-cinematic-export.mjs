import assert from "node:assert/strict";
import {readFileSync,statSync} from "node:fs";
import {resolve,join} from "node:path";
const root=resolve(process.argv[2]??"out");
const html=readFileSync(join(root,"cinematic/index.html"),"utf8");
assert.match(html,/Reality is a protocol/);
assert.match(html,/Concept stills, not a rigged 3D character/);
for(const chapter of ["awaken","capture","orchestrate","govern","command"])assert.ok(html.includes('id="'+chapter+'"'));
assert.match(html,/<meta name="robots" content="noindex, nofollow"/);
for(const [path,budget] of [["cinematic/override-storyboard.webp",300000],["cinematic/nyra-command-deck.glb",2*1024*1024]]){
  const size=statSync(join(root,path)).size;assert.ok(size>100&&size<budget);
}
console.log("Cinematic export has a complete no-JS storyboard and embedded assets");
