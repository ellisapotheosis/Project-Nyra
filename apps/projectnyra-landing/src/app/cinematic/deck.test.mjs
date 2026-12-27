import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import * as THREE from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {assetContract,validCharacterAsset} from "./asset-contract.mjs";

test("the exported environment has the named camera, unoccupied character anchor and 32-second clip",async()=>{
  const source=await readFile(new URL("../../../public"+assetContract.environment.url,import.meta.url));
  assert.ok(source.length<2*1024*1024);
  const buffer=source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength);
  const gltf=await new GLTFLoader().parseAsync(buffer,"");
  const camera=gltf.scene.getObjectByName(assetContract.environment.camera);
  const anchor=gltf.scene.getObjectByName(assetContract.environment.anchor);
  assert.ok(camera instanceof THREE.PerspectiveCamera);
  assert.ok(anchor);
  assert.equal(anchor.children.length,0);
  let skinned=0;
  gltf.scene.traverse(node=>{if(node instanceof THREE.SkinnedMesh)skinned++});
  assert.equal(skinned,0);
  const clip=gltf.animations.find(item=>item.name===assetContract.environment.clip);
  assert.ok(Math.abs(clip.duration-assetContract.seconds)<.1);
  const mixer=new THREE.AnimationMixer(gltf.scene);
  const action=mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;
  const pose=(time)=>{action.reset().play();mixer.setTime(time);gltf.scene.updateMatrixWorld(true);return camera.getWorldPosition(new THREE.Vector3()).toArray()};
  const beginning=pose(0),middle=pose(12),end=pose(32);
  assert.notDeepEqual(beginning,middle);assert.notDeepEqual(middle,end);
  assert.deepEqual(pose(0),beginning,"must rewind after ending");
});
test("only an explicit approved local character GLB and named clip are permitted",()=>{
  assert.equal(validCharacterAsset(null),true);
  assert.equal(validCharacterAsset({url:"/cinematic/nyra-character.glb",clip:"NYRA_CHARACTER_32S"}),true);
  for(const value of [{url:"https://example.com/a.glb",clip:"NYRA_CHARACTER_32S"},{url:"/cinematic/nyra-character.glb",clip:"different"},"remote"])assert.equal(validCharacterAsset(value),false);
});
