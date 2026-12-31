// Bounded deterministic rectilinear recursion, displayed as a dimensional signal network.
export const STRIDE = 7;
export function buildConstellation() {
  const lines=[];
  const violet=[.55,.32,1,.56], cyan=[.40,.91,.98,.76], faint=[.40,.29,.68,.24];
  const line=(a,b,c)=>lines.push(...a,...c,...b,...c);
  const branch=(x,y,z,step,side,depth,lane)=>{
    const a=[x,y,z],b=[x+side*step*.58,y,z+.15*step],c=[x+side*step,y+.36*step*Math.sin(lane+depth),z+.24*step];
    line(a,b,depth===0?faint:violet);line(b,c,lane%2?cyan:violet);
    if(depth>0){branch(...c,step*.61,side,depth-1,lane+1);branch(c[0],c[1]-.19*step,c[2]-.12,step*.48,side,depth-1,lane+2);}
  };
  for(let lane=0;lane<8;lane++){
    const side=lane%2?1:-1;
    branch(-side*1.65,-1.1+(lane%4)*.72,(lane-3.5)*.24,.46,side,2,lane);
  }
  for(let i=0;i<5;i++){
    const z=-.64+i*.29,x=-1.6+i*.17,y=-1.18+i*.11;
    line([x,y,z],[x+.42,y,z],cyan);line([x+.42,y,z],[x+.58,y+.21,z],cyan);
  }
  return new Float32Array(lines);
}
