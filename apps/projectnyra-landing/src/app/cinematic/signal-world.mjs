// Fictional examples; no customer records, quotes, decisions or live broker data.
export const signals=Object.freeze([
  {id:"call",label:"Call",type:"VOICE / INBOUND",message:"Can you call me back about the payment options?",intent:"Follow-up request",action:"Create a broker-review task",color:"#c39aff",phase:0},
  {id:"text",label:"Text",type:"SMS / INBOUND",message:"Could we compare the numbers with a rate buydown?",intent:"Scenario comparison",action:"Route to a broker for pricing review",color:"#78dfff",phase:1},
  {id:"email",label:"Email",type:"EMAIL / INBOUND",message:"I sent my paystubs. What documents are still needed?",intent:"Document question",action:"Surface the document checklist for review",color:"#b69bff",phase:2},
  {id:"voicemail",label:"Voicemail",type:"VOICE / MESSAGE",message:"Please let me know the next step.",intent:"Requested next steps",action:"Flag for consent and follow-up review",color:"#76f1d4",phase:3},
  {id:"ready",label:"Ready signal",type:"INTENT / REVIEW",message:"I’m ready to move forward. Can we discuss locking today?",intent:"Possible lock inquiry",action:"Hand off for broker review; no lock has been placed",color:"#e1b4ff",phase:4},
]);
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export function pointerSample(x,y,bounds){
  if(!Number.isFinite(x)||!Number.isFinite(y)||!bounds||!(bounds.width>0&&bounds.height>0))return [0,0];
  return [clamp((x-bounds.left)/bounds.width*2-1,-1,1),clamp((y-bounds.top)/bounds.height*2-1,-1,1)];
}
// Recursive triangular branching, three levels, capped vertex count.
// Geometry is not a character model and is not a recognized religious sigil.
export function buildFractal(){
  const positions=[];
  function branch(x,y,z,length,angle,depth){
    const nx=x+Math.cos(angle)*length, ny=y+Math.sin(angle)*length,nz=z+Math.sin(angle*2.1)*length*.42;
    positions.push(x,y,z,nx,ny,nz);
    if(depth>0)for(const spread of [-.78,0,.78])branch(nx,ny,nz,length*.52,angle+spread,depth-1);
  }
  for(let k=0;k<6;k++){
    const theta=k*Math.PI/3;
    branch(Math.cos(theta)*.62,1.7+Math.sin(theta)*.62,-.95,.62,theta,3);
  }
  return new Float32Array(positions);
}
export function signalPosition(id,seconds){
  const signal=signals.find(s=>s.id===id)??signals[0];
  const t=clamp(Number.isFinite(seconds)?seconds:0,0,32)/32;
  const phase=signal.phase*Math.PI*2/5;
  // Alternating incoming lanes converge around the aperture toward the final
  // chapter. The last (ready) signal travels further before it comes back.
  const handoff=clamp((t-(signal.phase*.13+.12))/.30,0,1);
  const smooth=handoff*handoff*(3-2*handoff);
  const angle=phase+t*Math.PI*1.6;
  const side=signal.phase%2===0?-1:1;
  const reach=signal.id==="ready"?2.5:1.65;
  const laneX=side*(reach+.14*Math.sin(angle));
  const laneY=1.25+.48*Math.sin(angle);
  const laneZ=.7*Math.sin(angle);
  const crownX=.55*Math.cos(phase+t*.6);
  const crownY=1.85+.48*Math.sin(phase+t*.6);
  const crownZ=-.28+.18*Math.sin(phase);
  return [laneX*(1-smooth)+crownX*smooth,laneY*(1-smooth)+crownY*smooth,laneZ*(1-smooth)+crownZ*smooth];
}
