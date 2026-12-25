// Original procedural wireframe, no external model or texture. Each line pair
// contains [x, y, z, r, g, b, a] for a bounded WebGL buffer.
export const STRIDE = 7;

export function buildConstellation() {
  const vertices = [];
  const violet = [0.52, 0.40, 1, 0.48];
  const teal = [0.21, 0.83, 0.72, 0.75];
  const gold = [0.98, 0.79, 0.51, 0.85];
  const pale = [0.83, 0.77, 1, 0.92];
  const faint = [0.50, 0.38, 0.88, 0.20];
  const line = (a, b, color) => vertices.push(...a, ...color, ...b, ...color);
  const ring = (radius, plane, color, segments = 64) => {
    const point = (i) => {
      const angle = i * 2 * Math.PI / segments;
      const x = radius * Math.cos(angle), y = radius * Math.sin(angle);
      if (plane === 1) return [x, 0, y];
      if (plane === 2) return [0, x, y];
      return [x, y, 0];
    };
    for (let i = 0; i < segments; i++) line(point(i), point(i + 1), color);
  };
  const octahedron = (center, radius, color) => {
    const points = [[radius,0,0],[-radius,0,0],[0,radius,0],[0,-radius,0],[0,0,radius],[0,0,-radius]]
      .map(p => p.map((v,i) => v + center[i]));
    for (let i=0;i<points.length;i++) for (let j=i+1;j<points.length;j++) {
      if (Math.floor(i/2) !== Math.floor(j/2)) line(points[i], points[j], color);
    }
  };
  ring(1.5, 0, violet); ring(1.5, 1, violet); ring(1.5, 2, faint);
  ring(1.14, 1, teal, 48);
  ring(0.62, 0, faint, 32); ring(0.62, 2, violet, 32);
  octahedron([0,0,0], 0.46, pale);

  const nodes = [[1.5,0,0],[0,0,1.5],[-1.5,0,0],[0,0,-1.5]];
  nodes.forEach((node,i) => {
    const color = i === 3 ? gold : teal;
    octahedron(node,0.18,color);
    line(node,[node[0]*0.34,0,node[2]*0.34],faint);
    line(node,[node[0],0.40,node[2]],color);
  });
  for (let i=0;i<24;i++) {
    const t=i*Math.PI/12;
    const a=[Math.cos(t)*1.70,0,Math.sin(t)*1.70];
    const b=[Math.cos(t)*1.78,0,Math.sin(t)*1.78];
    line(a,b,i%6===0?gold:faint);
  }
  return new Float32Array(vertices);
}
