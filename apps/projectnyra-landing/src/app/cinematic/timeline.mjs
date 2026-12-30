// Model-independent editorial timeline. Exact clips will be authored on one
// Nyra GLB rig; concept frames below are stills, not skeletal animation.
export const chapters = [
  { id:'awaken', label:'Awaken', title:'Meet Nyra.', art:'nyra-identity.webp', eyebrow:'01 / Intelligence comes into focus', description:'A guide to the intended AI-assisted command deck for mortgage operations. Your expertise remains in control.', clip:'nyra_awaken', from:0, to:5/32, frame:'0% 0%', camera:[0,1.56,2.2] },
  { id:'capture', label:'Capture', title:'Capture the moment.', art:'nyra-operational.webp', eyebrow:'02 / Intake', description:'A missed call or stray message can be a real opportunity. The intended workflow turns conversations into reviewable follow-up.', clip:'nyra_capture', from:5/32, to:11/32, frame:'100% 0%', camera:[.74,1.48,3.1] },
  { id:'orchestrate', label:'Orchestrate', title:'Turn complexity into clarity.', art:'nyra-turnaround.webp', eyebrow:'03 / Pipeline', description:'Follow the intended path from first contact to closing, with tasks and handoffs visible to the broker.', clip:'nyra_orchestrate', from:11/32, to:18/32, frame:'100% 0%', camera:[1.2,1.6,3.65] },
  { id:'govern', label:'Govern', title:'Intelligence, with human judgment.', art:'nyra-eye.webp', eyebrow:'04 / Review', description:'Consent, sensitive information, and review checkpoints belong behind deliberate access controls. Nyra assists; a broker makes the decisions.', clip:'nyra_govern', from:18/32, to:26/32, frame:'0% 100%', camera:[-.7,1.6,2.9] },
  { id:'command', label:'Command', title:'Take command.', art:'nyra-identity.webp', eyebrow:'05 / Workspace', description:'Explore the broker workspace or learn more about the platform as it is developed.', clip:'nyra_command', from:26/32, to:1, frame:'100% 100%', camera:[0,1.72,4.2] },
];

export function sampleTimeline(value) {
  const progress=Number.isFinite(value)?Math.max(0,Math.min(1,value)):0;
  const index=chapters.findIndex((chapter,i)=>progress<chapter.to||i===chapters.length-1);
  const chapter=chapters[index];
  const local=(progress-chapter.from)/(chapter.to-chapter.from);
  const nextCamera=chapters[Math.min(index+1,chapters.length-1)].camera;
  const eased=local*local*(3-2*local);
  return {progress, index, chapter, local, seconds:progress*32,
    camera:chapter.camera.map((position,i)=>position+(nextCamera[i]-position)*eased)};
}
export function activeChapterAt(tops, anchor) {
  let active=0;
  for(let i=0;i<tops.length;i++) {
    if(tops[i]<=anchor) active=i;
    else break;
  }
  return active;
}

// Use each chapter's actual bounds, not a global page percentage: this keeps
// the animation aligned when mobile content wraps or viewport height changes.
export function scrollSample(tops, anchor, end) {
  const index=activeChapterAt(tops,anchor);
  const chapter=chapters[index];
  const start=tops[index];
  const stop=index===chapters.length-1?end:tops[index+1];
  const local=Number.isFinite(start)&&Number.isFinite(stop)&&stop>start
    ? Math.max(0,Math.min(1,(anchor-start)/(stop-start))) : 0;
  return sampleTimeline(chapter.from+local*(chapter.to-chapter.from));
}
