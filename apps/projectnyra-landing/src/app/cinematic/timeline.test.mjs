import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chapters, sampleTimeline, activeChapterAt} from './timeline.mjs';

test('five narrative chapters in scroll order with valid normalized clip ranges', () => {
  assert.deepEqual(chapters.map(c=>c.id), ['awaken','capture','orchestrate','govern','command']);
  assert.equal(chapters[0].from, 0);
  assert.equal(chapters.at(-1).to, 1);
  for(let i=0;i<chapters.length;i++){
    assert.ok(chapters[i].to > chapters[i].from);
    if(i) assert.equal(chapters[i-1].to,chapters[i].from);
    assert.ok(chapters[i].clip && chapters[i].frame);
  }
});
test('timeline samples monotonically, clamped at endpoints and reversibly', () => {
  assert.equal(sampleTimeline(-1).chapter.id,'awaken');
  assert.equal(sampleTimeline(2).chapter.id,'command');
  assert.equal(sampleTimeline(Number.NaN).progress,0);
  const times=[0,.12,.22,.48,.66,.9,1];
  for(const time of times) {
    const state=sampleTimeline(time);
    assert.ok(state.local >= 0 && state.local <= 1);
    assert.deepEqual(state,sampleTimeline(time));
    assert.ok(state.camera.every(Number.isFinite));
  }
  assert.equal(sampleTimeline(1).local,1);
  assert.equal(sampleTimeline(chapters[1].from).chapter.id,'capture');
});
test('scroll spy prefers the latest chapter whose top reaches the viewport anchor',()=>{
  assert.equal(activeChapterAt([250,900,1550],400),0);
  assert.equal(activeChapterAt([-450,200,850],400),1);
  assert.equal(activeChapterAt([-1200,-550,100],400),2);
  assert.equal(activeChapterAt([600,1200],400),0);
  assert.equal(activeChapterAt([],400),0);
});

test("scroll advances continuously within each mapped chapter", async()=>{
  const {scrollSample}=await import("./timeline.mjs");
  assert.equal(scrollSample([100,200,300,400,500],150,600).seconds,2.5);
  assert.equal(scrollSample([100,200,300,400,500],250,600).seconds,8);
  assert.equal(scrollSample([100,200,300,400,500],550,600).seconds,29);
  assert.equal(scrollSample([100,200,300,400,500],650,600).seconds,32);
  assert.equal(scrollSample([100,200,300,400,500],50,600).seconds,0);
});
