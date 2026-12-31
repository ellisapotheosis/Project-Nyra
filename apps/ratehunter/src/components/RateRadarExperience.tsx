"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IndigoAction } from "./IndigoAction";
import type { Group, WebGLRenderer, Scene, PerspectiveCamera, AnimationMixer, AnimationAction } from "three";

const choices = [
  { title: "Purchase", copy: "Explore options for a home purchase." },
  { title: "Refinance", copy: "Discuss your existing mortgage and goals." },
  { title: "Home equity", copy: "Review equity and cash-out options." },
  { title: "Investment", copy: "Discuss financing for an investment property." },
] as const;
const url = "/visual/ratehunter-scenario-scan.glb";
const clip = "RATEHUNTER_SCENARIO_SCAN_16S";
type State = "idle" | "loading" | "ready" | "fallback";
const clamp = (n:number,min:number,max:number) => Math.min(max,Math.max(min,n));

export function RateRadarExperience() {
  const section=useRef<HTMLElement>(null);
  const frameHost=useRef<HTMLDivElement>(null);
  const draw=useRef<null|(()=>void)>(null);
  const [status,setStatus]=useState<State>("idle");
  const [hydrated,setHydrated]=useState(false);
  const [eligible,setEligible]=useState(false);
  const [enabled,setEnabled]=useState(false);
  const [visible,setVisible]=useState(false);
  const [seen,setSeen]=useState(false);
  const visibleRef=useRef(false);
  const drawFrame=useRef(0);
  const [selection,setSelection]=useState<number|null>(null);
  const [scrollState,setScrollState]=useState(0);
  const [motion,setMotion]=useState(false);
  const manuallyChosen=useRef(false);
  const position=useRef(0);
  const pointer=useRef<[number,number]>([0,0]);
  const chosen=useRef<number|null>(null);
  const shown=selection??scrollState;
  const report=useCallback((s:State)=>setStatus(s),[]);
  const requestDraw=useCallback(()=>{
    if(!drawFrame.current&&visibleRef.current&&!document.hidden){
      drawFrame.current=requestAnimationFrame(()=>{drawFrame.current=0;draw.current?.();});
    }
  },[]);
  useEffect(()=>()=>cancelAnimationFrame(drawFrame.current),[]);
  useEffect(()=>{
    if(!section.current)return;
    setHydrated(true);
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
    const forced=window.matchMedia("(forced-colors: active)");
    const desktop=window.matchMedia("(min-width: 900px) and (pointer: fine)");
    const update=()=>{
      const permitted=!reduced.matches&&!forced.matches;
      setMotion(permitted);setEligible(permitted);
      if(!permitted)setEnabled(false);
      else if(desktop.matches&&!manuallyChosen.current)setEnabled(true);
    };
    update();reduced.addEventListener("change",update);forced.addEventListener("change",update);desktop.addEventListener("change",update);
    let raf=0;let onScreen=false;
    const readScroll=()=>{
      raf=0;
      if(!section.current||!onScreen||document.hidden)return;
      const rect=section.current.getBoundingClientRect();
      const p=clamp((window.innerHeight*.76-rect.top)/Math.max(1,rect.height),0,.9995);
      position.current=p*16;
      setScrollState(Math.min(3,Math.floor(p*4)));
      if(chosen.current===null)requestDraw();
    };
    const enqueue=()=>{if(onScreen&&!raf&&!document.hidden)raf=requestAnimationFrame(readScroll);};
    if(typeof IntersectionObserver==="undefined"){return()=>{reduced.removeEventListener("change",update);forced.removeEventListener("change",update);desktop.removeEventListener("change",update);};}
    const observer=new IntersectionObserver(([entry])=>{
      onScreen=entry.isIntersecting;visibleRef.current=onScreen;setVisible(onScreen);if(onScreen){setSeen(true);enqueue();requestDraw();}
    },{rootMargin:"80px 0px"});
    observer.observe(section.current);
    window.addEventListener("scroll",enqueue,{passive:true});window.addEventListener("resize",enqueue,{passive:true});
    document.addEventListener("visibilitychange",enqueue);
    return()=>{observer.disconnect();cancelAnimationFrame(raf);reduced.removeEventListener("change",update);forced.removeEventListener("change",update);desktop.removeEventListener("change",update);window.removeEventListener("scroll",enqueue);window.removeEventListener("resize",enqueue);document.removeEventListener("visibilitychange",enqueue);};
  },[requestDraw]);
  useEffect(()=>{
    chosen.current=selection;requestDraw();
  },[selection,requestDraw]);

  // Load the existing pinned renderer only for an eligible, in-view enhancement.
  // No start gate on desktop; no GLB fetch in reduced-motion, forced-colors or no-JS mode.
  useEffect(()=>{
    if(!eligible||!enabled||!seen||!frameHost.current)return;
    const host=frameHost.current;
    let stopped=false;
    let renderer:WebGLRenderer|undefined,scene:Scene|undefined,root:Group|undefined,
      camera:PerspectiveCamera|undefined,mixer:AnimationMixer|undefined,action:AnimationAction|undefined;
    let resize:ResizeObserver|undefined;
    let width=0,height=0,rendered=false;
    const fail=()=>{if(!stopped){report("fallback");draw.current=null;setEnabled(false);manuallyChosen.current=true;}};
    const lost=(event:Event)=>{event.preventDefault();fail();};
    const run=async()=>{
      try{
        report("loading");
        const [THREE,loaders]=await Promise.all([import("three"),import("three/examples/jsm/loaders/GLTFLoader.js")]);
        if(stopped)return;
        renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:"low-power"});
        renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
        renderer.outputColorSpace=THREE.SRGBColorSpace;
        renderer.toneMapping=THREE.ACESFilmicToneMapping;
        renderer.domElement.addEventListener("webglcontextlost",lost);host.append(renderer.domElement);
        renderer.domElement.style.width="100%";renderer.domElement.style.height="100%";
        scene=new THREE.Scene();
        camera=new THREE.PerspectiveCamera(42,1,.05,20);
        scene.add(new THREE.HemisphereLight("#dedfff","#17132e",2.2));
        const key=new THREE.DirectionalLight("#e4ddff",2.8);key.position.set(2,3,4);scene.add(key);
        const fill=new THREE.DirectionalLight("#8a8dff",1.3);fill.position.set(-3,1,2);scene.add(fill);
        const asset=await new loaders.GLTFLoader().loadAsync(url);
        const dispose=(g:Group)=>{
          g.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();const m=Array.isArray(o.material)?o.material:[o.material];m.forEach(v=>v.dispose());}});
        };
        if(stopped){dispose(asset.scene);return;}
        root=asset.scene;
        const c=asset.animations.find(a=>a.name===clip);
        if(!c||Math.abs(c.duration-16)>.1){dispose(root);root=undefined;throw Error("Unexpected radar asset");}
        scene.add(root);mixer=new THREE.AnimationMixer(root);
        action=mixer.clipAction(c).setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
        const paint=()=>{
          if(stopped||!visibleRef.current||document.hidden||!renderer||!camera||!scene||!mixer||!action)return;
          const w=host.clientWidth,h=host.clientHeight;if(w<=0||h<=0)return;
          const t=chosen.current===null?position.current:chosen.current*4;
          action.reset().play();mixer.setTime(clamp(t,0,16));
          const [x,y]=pointer.current;camera.position.set(.30+x*.13,.55+y*.10,3.70);
          camera.lookAt(0,0,0);camera.aspect=w/h;camera.updateProjectionMatrix();
          if(width!==w||height!==h){renderer.setSize(w,h,false);width=w;height=h;}
          try{renderer.render(scene,camera);if(!rendered){rendered=true;report("ready");}}catch{fail();}
        };
        draw.current=paint;resize=new ResizeObserver(paint);resize.observe(host);paint();
      }catch{fail();}
    };
    void run();
    const resume=()=>{if(!document.hidden)requestDraw();};document.addEventListener("visibilitychange",resume);
    return()=>{
      stopped=true;draw.current=null;resize?.disconnect();document.removeEventListener("visibilitychange",resume);
      mixer?.stopAllAction();if(root){mixer?.uncacheRoot(root);root.traverse(o=>{
        if("geometry" in o&&"material" in o){
          const mesh=o as import("three").Mesh;mesh.geometry?.dispose();(Array.isArray(mesh.material)?mesh.material:[mesh.material]).forEach(m=>m?.dispose());
        }
      });}
      if(renderer){renderer.domElement.removeEventListener("webglcontextlost",lost);renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();}
    };
  },[enabled,eligible,seen,report,requestDraw]);

  return <section className="rh-section rh-radar" ref={section} aria-labelledby="radar-heading">
    <div className="rh-wrap rh-radar-grid">
      <div className="rh-radar-copy">
        <p className="rh-eyebrow"><span aria-hidden="true"/> Explore your options</p>
        <h2 id="radar-heading">A clearer path to your next mortgage.</h2>
        <p className="rh-section-intro">Choose a financing goal and discuss the available options with your broker. This visual guide is illustrative, not a live rate feed or a quote.</p>
        <div className="rh-radar-choices" role="group" aria-label="Financing goal">
          {choices.map(({title},i)=><button type="button" key={title} aria-pressed={shown===i} disabled={!hydrated}
            onClick={()=>setSelection(i)}>{title}</button>)}
        </div>
        <p className="rh-radar-detail" aria-live="polite">{choices[shown].copy}</p>
        <noscript><p>Explore all financing goals on the loan programs page. Interactive radar requires JavaScript.</p></noscript>
        <div className="rh-radar-actions">
          <IndigoAction href="/programs" className="rh-button" effect="radar">View loan programs</IndigoAction>
          {selection!==null&&<button type="button" className="rh-radar-toggle" onClick={()=>setSelection(null)}>Follow scroll</button>}
        </div>
      </div>
      <div className="rh-radar-panel">
        <div className="rh-radar-caption"><span>FINANCING RADAR</span><span>ILLUSTRATIVE</span></div>
        <div className="rh-radar-viewport" onPointerMove={e=>{
          if(!motion||e.pointerType!=="mouse")return;const rect=e.currentTarget.getBoundingClientRect();
          pointer.current=[clamp((e.clientX-rect.left)/rect.width*2-1,-1,1),clamp((e.clientY-rect.top)/rect.height*2-1,-1,1) ];requestDraw();
        }} onPointerLeave={()=>{pointer.current=[0,0 ];requestDraw();}}>
          {/* Static art is always present and never depends on JS or WebGL. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/visual/ratehunter-scenario-scan.webp" width="800" height="600" loading="lazy" alt="" />
          <div className="rh-radar-canvas" aria-hidden="true" ref={frameHost} data-ready={visible&&enabled&&status==="ready"} />
        </div>
        <div className="rh-radar-caption rh-radar-footer">
          <span role="status">{status==="fallback"?"Static radar retained":enabled&&visible&&status==="ready"?"Interactive 3D radar":enabled&&visible&&status==="loading"?"Loading radar…":"Illustrative radar"}</span>
          {eligible&&status!=="fallback"&&<button type="button" className="rh-radar-toggle" aria-pressed={enabled} onClick={()=>{manuallyChosen.current=true;report("idle");setEnabled(e=>!e);}}>
            {enabled?"Use static radar":"Enable 3D radar"}
          </button>}
        </div>
      </div>
    </div>
  </section>;
}
