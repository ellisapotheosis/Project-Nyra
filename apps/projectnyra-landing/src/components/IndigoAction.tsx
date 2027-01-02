"use client";

import { useEffect, useRef, type AnchorHTMLAttributes, type PointerEvent } from "react";
import styles from "./indigo-action.module.css";

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & {
  effect?: "oil" | "radar" | "mercury";
  shader?: boolean;
};
const vertex = `#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0.,1.); }`;
// Original compact thin-film shader informed by Magic UI's dispersion/oil-slick
// design examples. No textures, imports, external data, or per-frame allocation.
const fragment = `#version 300 es
precision mediump float;
uniform vec2 size, hand;
uniform float elapsed, pulse;
out vec4 color;
void main() {
  vec2 uv=gl_FragCoord.xy/size, p=(uv-.5)*vec2(size.x/size.y,1.);
  vec2 h=(hand-.5)*vec2(size.x/size.y,1.);
  float d=length(p-h);
  float wave=exp(-pow(d-pulse*2.0,2.)*45.)*exp(-pulse*4.)*sin((d-pulse*2.)*17.);
  vec2 q=p+vec2(.06*sin(p.y*13.+elapsed),.07*cos(p.x*4.-elapsed*.6));
  float f=.5+.5*sin(q.x*2.6+q.y*6.+.35*sin(q.x*5.)+elapsed*.8+wave*.55);
  vec3 indigo=vec3(.13,.09,.37), lilac=vec3(.46,.32,.78), blue=vec3(.12,.34,.66);
  vec3 c=mix(indigo,lilac,smoothstep(.12,.84,f));c=mix(c,blue,.26+.17*cos(q.x*4.+elapsed));
  float shine=pow(max(0.,sin(q.x*5.+q.y*12.+elapsed*.7)),16.);
  float edge=pow(abs(uv.y-.5)*2.,4.);
  c=c*.56+vec3(.13,.11,.25)*max(shine,edge*.55)+vec3(.095,.12,.26)*max(wave,0.);
  // Keep the label region dim enough for opaque white text.
  c*=.72+.20*edge; color=vec4(c,1.);
}`;
function compile(gl: WebGL2RenderingContext, kind: number, code: string) {
  const s=gl.createShader(kind);
  if(!s) return null;
  gl.shaderSource(s,code);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){gl.deleteShader(s);return null;}
  return s;
}
export function IndigoAction({effect="oil",shader=false,className="",children,onPointerDown,onKeyDown,...props}:Props) {
  const anchor=useRef<HTMLAnchorElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const hand=useRef<[number,number]>([.5,.5]);
  const pressed=useRef(-1);
  const pulse=useRef<HTMLSpanElement>(null);
  const cursor=(event:PointerEvent<HTMLAnchorElement>)=>{
    const rect=event.currentTarget.getBoundingClientRect();
    hand.current=[Math.max(0,Math.min(1,(event.clientX-rect.left)/Math.max(1,rect.width))),Math.max(0,Math.min(1,(rect.bottom-event.clientY)/Math.max(1,rect.height)))];
  };
  function flash(x:number,y:number) {
    if(!anchor.current||!pulse.current||typeof pulse.current.animate!=="function"||(window.matchMedia("(prefers-reduced-motion: reduce)").matches||window.matchMedia("(forced-colors: active)").matches))return;
    anchor.current.style.setProperty("--prism-x",`${x*100}%`);anchor.current.style.setProperty("--prism-y",`${(1-y)*100}%`);
    pressed.current=performance.now();
    pulse.current.getAnimations?.().forEach(a=>a.cancel());
    pulse.current.animate([{transform:"translate(-50%,-50%) scale(.02)",opacity:.8},{transform:"translate(-50%,-50%) scale(1.7)",opacity:0}],{duration:650,easing:"ease-out"});
  }
  useEffect(()=>{
    if(!shader||!anchor.current||!canvas.current)return;
    const el=anchor.current,cv=canvas.current;
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)"),fine=window.matchMedia("(pointer:fine) and (hover:hover)"),forced=window.matchMedia("(forced-colors: active)");
    let gl:WebGL2RenderingContext|null=null,program:WebGLProgram|null=null,raf=0,visible=true,hover=false,failed=false,ready=false,start=0;
    let uSize:WebGLUniformLocation|null=null,uHand:WebGLUniformLocation|null=null,uTime:WebGLUniformLocation|null=null,uPulse:WebGLUniformLocation|null=null;
    const halt=()=>{if(raf)cancelAnimationFrame(raf);raf=0;cv.dataset.ready="false";};
    const init=()=>{
      if(ready)return true;
      if(failed)return false;
      try{
        gl=cv.getContext("webgl2",{alpha:false,antialias:false,powerPreference:"low-power",preserveDrawingBuffer:false});
        if(!gl)throw Error();
        const v=compile(gl,gl.VERTEX_SHADER,vertex),f=compile(gl,gl.FRAGMENT_SHADER,fragment);
        if(!v||!f){if(v)gl.deleteShader(v);if(f)gl.deleteShader(f);throw Error();}
        program=gl.createProgram();if(!program){gl.deleteShader(v);gl.deleteShader(f);throw Error();}
        gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);gl.deleteShader(v);gl.deleteShader(f);
        if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error();
        gl.useProgram(program);uSize=gl.getUniformLocation(program,"size");uHand=gl.getUniformLocation(program,"hand");uTime=gl.getUniformLocation(program,"elapsed");uPulse=gl.getUniformLocation(program,"pulse");
        ready=true;start=performance.now();return true;
      }catch{failed=true;halt();return false;}
    };
    const canRun=()=>hover&&visible&&!document.hidden&&!reduced.matches&&fine.matches&&!forced.matches&&!failed;
    const draw=(now:number)=>{
      raf=0;if(!canRun()||!gl||!program){halt();return;}
      const rect=el.getBoundingClientRect();const ratio=Math.min(window.devicePixelRatio||1,1.25);
      const width=Math.max(1,Math.round(rect.width*ratio)),height=Math.max(1,Math.round(rect.height*ratio));
      if(cv.width!==width||cv.height!==height){cv.width=width;cv.height=height;gl.viewport(0,0,width,height);}
      gl.uniform2f(uSize,width,height);gl.uniform2f(uHand,...hand.current);gl.uniform1f(uTime,(now-start)*.001);
      gl.uniform1f(uPulse,pressed.current<0?10:Math.min(10,(now-pressed.current)*.001));
      gl.drawArrays(gl.TRIANGLES,0,3);cv.dataset.ready="true";
      raf=requestAnimationFrame(draw);
    };
    const sync=()=>{if(!canRun()){halt();return;}if(!init())return;if(!raf)raf=requestAnimationFrame(draw);};
    const enter=()=>{hover=true;sync();};const leave=()=>{hover=false;halt();};
    const lost=(e:Event)=>{e.preventDefault();failed=true;halt();};
    el.addEventListener("pointerenter",enter);el.addEventListener("pointerleave",leave);cv.addEventListener("webglcontextlost",lost);
    reduced.addEventListener("change",sync);fine.addEventListener("change",sync);forced.addEventListener("change",sync);document.addEventListener("visibilitychange",sync);
    const observer=typeof IntersectionObserver==="undefined"?null:new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting??false;sync();});
    observer?.observe(el);
    return ()=>{halt();observer?.disconnect();el.removeEventListener("pointerenter",enter);el.removeEventListener("pointerleave",leave);cv.removeEventListener("webglcontextlost",lost);reduced.removeEventListener("change",sync);fine.removeEventListener("change",sync);forced.removeEventListener("change",sync);document.removeEventListener("visibilitychange",sync);if(gl&&program)gl.deleteProgram(program);gl?.getExtension("WEBGL_lose_context")?.loseContext();};
  },[shader]);
  return <a {...props} ref={anchor} data-prism={effect} className={`${styles.action} ${className}`}
      onPointerMove={cursor} onPointerDown={e=>{cursor(e);flash(...hand.current);onPointerDown?.(e);}}
      onKeyDown={e=>{if(e.key==="Enter")flash(.5,.5);onKeyDown?.(e);}}>
    {shader&&<canvas ref={canvas} className={styles.shader} aria-hidden="true" data-ready="false"/>}
    <span className={styles.refraction} aria-hidden="true"/>
    <span ref={pulse} className={styles.ripple} aria-hidden="true"/>
    <span className={styles.label}>{children}</span>
  </a>;
}
