import test from "node:test";
import assert from "node:assert/strict";
import {pointerSample,buildFractal,signalPosition,signals} from "./signal-world.mjs";
test("pointer input is finite, normalized and clamped",()=>{
  assert.deepEqual(pointerSample(50,30,{left:0,top:0,width:100,height:60}),[0,0]);
  assert.deepEqual(pointerSample(-100,150,{left:0,top:0,width:100,height:60}),[-1,1]);
  assert.deepEqual(pointerSample(NaN,NaN,{left:0,top:0,width:0,height:0}),[0,0]);
});
test("recursive signal geometry is deterministic and strictly bounded",()=>{
  const points=buildFractal();
  assert.ok(points instanceof Float32Array);
  assert.equal(points.length%6,0);
  assert.ok(points.length>120&&points.length<3000);
  assert.deepEqual(points,buildFractal());
  assert.ok([...points].every(x=>Number.isFinite(x)&&Math.abs(x)<5));
  assert.ok(new Set([...points].filter((_,i)=>i%3===2).map(x=>x.toFixed(3))).size>20);
});
test("all fictional signal routes are distinct, bounded, seekable and reversible",()=>{
  assert.equal(signals.length,5);
  assert.equal(new Set(signals.map(x=>x.id)).size,5);
  for(const signal of signals){
    const a=signalPosition(signal.id,0),b=signalPosition(signal.id,16),c=signalPosition(signal.id,32);
    assert.notDeepEqual(a,b);
    assert.notDeepEqual(b,c);
    assert.deepEqual(signalPosition(signal.id,0),a);
    assert.ok([...a,...b,...c].every(x=>Number.isFinite(x)&&Math.abs(x)<5));
  }
  assert.deepEqual(signalPosition("invalid",Infinity),signalPosition(signals[0].id,0));
});
