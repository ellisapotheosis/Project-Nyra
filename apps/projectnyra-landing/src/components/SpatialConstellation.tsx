"use client";

import { useEffect, useRef, useState } from "react";
import { buildConstellation, STRIDE } from "./spatial-geometry.mjs";
import styles from "./spatial-constellation.module.css";

type Renderer = "fallback" | "webgl";
type Controller = { motion: (enabled: boolean) => void; dispose: () => void };

const vertexSource = `
attribute vec3 aPosition;
attribute vec4 aColor;
uniform float uAngle;
uniform float uAspect;
varying vec4 vColor;
void main() {
  float cy = cos(uAngle), sy = sin(uAngle);
  vec3 p = vec3(cy*aPosition.x+sy*aPosition.z, aPosition.y, -sy*aPosition.x+cy*aPosition.z);
  float cx=cos(0.52), sx=sin(0.52);
  p=vec3(p.x,cx*p.y-sx*p.z,sx*p.y+cx*p.z);
  float depth=4.8+p.z;
  gl_Position=vec4(p.x*2.20/max(uAspect,1.0),p.y*2.20*min(uAspect,1.0),p.z*0.5,depth);
  vColor=vec4(aColor.rgb*(1.0-p.z*0.12),aColor.a);
}`;
const fragmentSource = `
precision mediump float;
varying vec4 vColor;
void main(){gl_FragColor=vColor;}
`;

function shader(gl: WebGLRenderingContext, kind: number, source: string) {
  const value = gl.createShader(kind);
  if (!value) throw new Error("Shader allocation failed");
  gl.shaderSource(value,source);
  gl.compileShader(value);
  if (!gl.getShaderParameter(value,gl.COMPILE_STATUS)) {
    gl.deleteShader(value);
    throw new Error("Shader compilation failed");
  }
  return value;
}

function setup(canvas: HTMLCanvasElement, lost: () => void): Controller | null {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl", { alpha: true, antialias: true, powerPreference: "low-power" });
  } catch { return null; }
  if (!gl) return null;
  const ctx = gl;
  let vertex: WebGLShader | null = null, fragment: WebGLShader | null = null;
  let program: WebGLProgram | null = null, buffer: WebGLBuffer | null = null;
  let frame = 0, playing = false, inView = true, disposed = false, last = 0, angle = 0.67;
  let resize: ResizeObserver | undefined, intersection: IntersectionObserver | undefined;

  function cancel() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancel();
    resize?.disconnect();
    intersection?.disconnect();
    window.removeEventListener("resize", renderStatic);
    document.removeEventListener("visibilitychange", reconcile);
    canvas.removeEventListener("webglcontextlost", fail);
    if (buffer) ctx.deleteBuffer(buffer);
    if (program) ctx.deleteProgram(program);
    if (vertex) ctx.deleteShader(vertex);
    if (fragment) ctx.deleteShader(fragment);
  }
  function fail(event?: Event) {
    event?.preventDefault();
    dispose();
    lost();
  }
  function canPlay() { return playing && inView && !document.hidden && !disposed; }
  function reconcile() {
    if (canPlay()) {
      if (!frame) frame = requestAnimationFrame(tick);
    } else cancel();
  }
  let angleUniform: WebGLUniformLocation | null = null;
  let aspectUniform: WebGLUniformLocation | null = null;
  let count = 0;
  function draw() {
    if (disposed) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(1,Math.min(1400,Math.round(canvas.clientWidth*dpr)));
    const height = Math.max(1,Math.min(1000,Math.round(canvas.clientHeight*dpr)));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width=width;
      canvas.height=height;
    }
    ctx.viewport(0,0,width,height);
    ctx.clear(ctx.COLOR_BUFFER_BIT);
    ctx.uniform1f(angleUniform,angle);
    ctx.uniform1f(aspectUniform,width/height);
    ctx.drawArrays(ctx.LINES,0,count);
    if (ctx.getError() !== ctx.NO_ERROR || ctx.isContextLost()) throw new Error("Scene draw failed");
  }
  function renderStatic() {
    try { draw(); } catch { fail(); }
  }
  function tick(now: number) {
    frame=0;
    if (!canPlay()) { last=0; return; }
    if (last) angle=(angle+Math.min(50,now-last)*0.00032)%(2*Math.PI);
    last=now;
    try { draw(); } catch { fail(); return; }
    reconcile();
  }
  try {
    vertex=shader(ctx,ctx.VERTEX_SHADER,vertexSource);
    fragment=shader(ctx,ctx.FRAGMENT_SHADER,fragmentSource);
    program=ctx.createProgram();
    buffer=ctx.createBuffer();
    if (!program || !buffer) throw new Error("Scene allocation failed");
    ctx.attachShader(program,vertex);
    ctx.attachShader(program,fragment);
    ctx.linkProgram(program);
    if (!ctx.getProgramParameter(program,ctx.LINK_STATUS)) throw new Error("Program link failed");
    ctx.useProgram(program);
    const vertices=buildConstellation();
    count=vertices.length/STRIDE;
    ctx.bindBuffer(ctx.ARRAY_BUFFER,buffer);
    ctx.bufferData(ctx.ARRAY_BUFFER,vertices,ctx.STATIC_DRAW);
    const position=ctx.getAttribLocation(program,"aPosition");
    const color=ctx.getAttribLocation(program,"aColor");
    angleUniform=ctx.getUniformLocation(program,"uAngle");
    aspectUniform=ctx.getUniformLocation(program,"uAspect");
    if (position<0 || color<0 || !angleUniform || !aspectUniform) throw new Error("Scene attributes unavailable");
    ctx.enableVertexAttribArray(position);
    ctx.vertexAttribPointer(position,3,ctx.FLOAT,false,STRIDE*4,0);
    ctx.enableVertexAttribArray(color);
    ctx.vertexAttribPointer(color,4,ctx.FLOAT,false,STRIDE*4,3*4);
    ctx.clearColor(0,0,0,0);
    ctx.enable(ctx.BLEND);
    ctx.blendFunc(ctx.SRC_ALPHA,ctx.ONE_MINUS_SRC_ALPHA);
    draw();
    canvas.addEventListener("webglcontextlost",fail);
    document.addEventListener("visibilitychange",reconcile);
    if (typeof ResizeObserver === "function") { resize=new ResizeObserver(renderStatic); resize.observe(canvas); }
    else window.addEventListener("resize",renderStatic);
    if (typeof IntersectionObserver === "function") {
      intersection=new IntersectionObserver(([entry]) => { inView=entry.isIntersecting; reconcile(); });
      intersection.observe(canvas);
    }
    return {motion(enabled) { playing=enabled; reconcile(); }, dispose};
  } catch { dispose(); return null; }
}

function StaticConstellation() {
  return (
    <svg className={styles.fallback} viewBox="0 0 400 300" aria-hidden="true" focusable="false">
      <g fill="none" stroke="#846cf0" opacity=".55">
        <ellipse cx="200" cy="150" rx="143" ry="56" transform="rotate(-18 200 150)" />
        <ellipse cx="200" cy="150" rx="143" ry="56" transform="rotate(30 200 150)" />
        <ellipse cx="200" cy="150" rx="77" ry="124" transform="rotate(-30 200 150)" />
      </g>
      <g stroke="#40d9b6" fill="none" strokeWidth="1.5">
        <path d="M72 119 200 150 317 192 M131 216 200 150 273 83" opacity=".55" />
        {[[72,119],[317,192],[131,216],[273,83]].map(([x,y])=>(
          <path key={x} d={`M${x} ${y-11} l11 11 -11 11 -11 -11z`} />
        ))}
      </g>
      <g stroke="#d6c7ff" fill="#392b69" fillOpacity=".5" strokeWidth="1.5">
        <path d="M200 113 240 150 200 187 160 150z M200 113v74 M160 150h80" />
      </g>
    </svg>
  );
}

export function SpatialConstellation() {
  const canvas=useRef<HTMLCanvasElement>(null);
  const controller=useRef<Controller|null>(null);
  const [renderer,setRenderer]=useState<Renderer>("fallback");
  const [reduced,setReduced]=useState(false);
  const [playing,setPlaying]=useState(false);
  useEffect(() => {
    const preference=window.matchMedia("(prefers-reduced-motion: reduce)");
    let mounted=true;
    const reset=()=> {
      controller.current?.dispose();
      controller.current=null;
      setRenderer("fallback");
      setPlaying(false);
      setReduced(preference.matches);
      if (preference.matches || !canvas.current) return;
      const value=setup(canvas.current,()=>{
        if (!mounted) return;
        controller.current=null;
        setPlaying(false);
        setRenderer("fallback");
      });
      if (value) { controller.current=value; setRenderer("webgl"); }
    };
    reset();
    preference.addEventListener("change",reset);
    return () => {
      mounted=false;
      preference.removeEventListener("change",reset);
      controller.current?.dispose();
      controller.current=null;
    };
  },[]);
  const toggle=()=> {
    if (!controller.current || reduced) return;
    const next=!playing;
    controller.current.motion(next);
    setPlaying(next);
  };
  return (
    <section className={styles.panel} aria-label="Workflow constellation">
      <div className={styles.heading}><p>Workflow constellation</p><span>01 — 04</span></div>
      <div className={styles.stage} data-renderer={renderer} data-motion={playing?"playing":"paused"}>
        <StaticConstellation />
        <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
      </div>
      <div className={styles.controls}>
        <span role="status">{reduced ? "Reduced-motion illustration" : renderer === "webgl" ? (playing ? "Rotating 3D scene" : "Static 3D scene") : "Static illustration"}</span>
        <button type="button" onClick={toggle} aria-pressed={playing} disabled={renderer!=="webgl" || reduced}>
          Rotate scene
        </button>
      </div>
      <ol className={styles.legend}>
        {["Intake","Pipeline","Review","Workspace"].map((label,i)=><li key={label}><span>{String(i+1).padStart(2,"0")}</span>{label}</li>)}
      </ol>
    </section>
  );
}
