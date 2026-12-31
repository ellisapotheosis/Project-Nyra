import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {assetContract,validCharacterAsset} from "../src/app/cinematic/asset-contract.mjs";
const root=fileURLToPath(new URL("../public",import.meta.url));

function readGlb(path,maxBytes){
  const bytes=readFileSync(path);
  assert.ok(bytes.length>=20 && bytes.length<=maxBytes,"GLB size outside budget");
  assert.equal(bytes.toString("ascii",0,4),"glTF");
  assert.equal(bytes.readUInt32LE(4),2);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const count=bytes.readUInt32LE(12);
  assert.ok(count>0 && count%4===0 && count+20<=bytes.length,"Invalid JSON chunk");
  assert.equal(bytes.toString("ascii",16,20),"JSON");
  const doc=JSON.parse(bytes.toString("utf8",20,20+count));
  const binaryOffset=count+20;
  assert.ok(bytes.length>=binaryOffset+8,"Missing binary chunk");
  assert.equal(bytes.toString("ascii",binaryOffset+4,binaryOffset+8),"BIN\0");
  const binarySize=bytes.readUInt32LE(binaryOffset);
  assert.equal(binaryOffset+8+binarySize,bytes.length);
  for(const collection of [doc.buffers,doc.images]) for(const entry of collection??[])
    assert.ok(!("uri" in entry),"GLB must be self-contained: external URI prohibited");
  assert.equal(doc.buffers?.length,1);
  assert.ok(doc.buffers[0].byteLength<=binarySize && doc.buffers[0].byteLength>=binarySize-3);
  for(const view of doc.bufferViews??[]){
    assert.equal(view.buffer,0);
    assert.ok((view.byteOffset??0)+view.byteLength<=doc.buffers[0].byteLength);
  }
  assert.equal(doc.asset.version,"2.0");
  return doc;
}
function clip(doc,name){
  const found=doc.animations?.find(entry=>entry.name===name);
  assert.ok(found&&found.channels.length>0,"Required animation missing");
  const ranges=found.samplers.map(s=>doc.accessors[s.input]);
  assert.ok(ranges.every(range=>range?.type==="SCALAR"&&range.componentType===5126&&range.min?.length===1&&range.max?.length===1));
  assert.ok(Math.min(...ranges.map(a=>a.min[0]))<=.001);
  assert.ok(Math.abs(Math.max(...ranges.map(a=>a.max[0]))-assetContract.seconds)<.1);
}
const deck=readGlb(root+assetContract.environment.url,2*1024*1024);
assert.ok(deck.nodes.some(node=>node.name===assetContract.environment.anchor&&!node.children?.length));
assert.ok(deck.nodes.some(node=>node.name===assetContract.environment.camera&&deck.cameras?.[node.camera]?.type==="perspective"));
assert.equal(deck.skins?.length??0,0);
assert.ok(deck.nodes.some(node=>node.name==="SIGNAL_FLOW_FIELD"),"Missing new geometric signal field");
assert.ok(!deck.nodes.some(node=>/metatron|sacred geometry/i.test(node.name??"")),"Legacy sacred-geometry motif in final GLB");
clip(deck,assetContract.environment.clip);
assert.ok(validCharacterAsset(assetContract.character));
const rigPath=process.argv[2] || (assetContract.character&&root+assetContract.character.url);
if(rigPath){
  const rig=readGlb(resolve(rigPath),20*1024*1024);
  assert.ok(rig.skins?.length,"Character has no skin");
  assert.ok(rig.nodes.some(node=>Number.isInteger(node.skin)&&Number.isInteger(node.mesh)));
  clip(rig,"NYRA_CHARACTER_32S");
  console.log("Character GLB structural gate passed (visual, deformation and GPU QA still required)");
}else console.log("No approved character GLB configured; environment-only preview");
const artwork=JSON.parse(readFileSync(new URL("../CANON-ART-PROVENANCE.json",import.meta.url),"utf8"));
const expected=["nyra-identity.webp","nyra-operational.webp","nyra-turnaround.webp","nyra-eye.webp"];
assert.deepEqual(artwork.map(item=>item.file),expected);
let total=0;
for(const item of artwork){
  const file=readFileSync(root+"/cinematic/canon/"+item.file);
  assert.ok(file.length===item.bytes&&/^[0-9a-f]{64}$/.test(item.source_sha256));
  assert.equal(createHash("sha256").update(file).digest("hex"),item.asset_sha256);
  assert.equal(file.toString("ascii",8,12),"WEBP");
  total+=file.length;
}
assert.ok(total<=350000,"Canonical artwork exceeds initial web budget");
console.log("Canonical artwork integrity passed:",total,"bytes");
console.log("Embedded cinematic assets passed structural checks");

