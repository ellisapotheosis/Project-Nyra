"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import type { UnicornSceneProps, UnicornStudioScene } from "unicornstudio/next";

/** Authored scene ID supplied by the owner. Public commercial use requires an
 * active Unicorn Studio commercial license. The default build never loads it. */
const PROJECT_ID = "2PqPrYgE6HOsT7LXZ2FP";
const ENABLED = process.env.NEXT_PUBLIC_RATEHUNTER_UNICORN_HERO === "true";
const VARIABLES = { Color: "#5548e8" };
const loadScene = () => import("unicornstudio/next").then(mod => mod.default);
const supportsWebGL2 = () => {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { powerPreference: "low-power" });
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch { return false; }
};

export function RateHunterUnicornHero() {
  const root = useRef<HTMLDivElement>(null);
  const scene = useRef<UnicornStudioScene | null>(null);
  const [Scene,setScene] = useState<ComponentType<UnicornSceneProps> | null>(null);
  const [allowed,setAllowed] = useState(false);
  const [visible,setVisible] = useState(false);
  const [mobile,setMobile] = useState(false);
  const [failed,setFailed] = useState(false);
  const [ready,setReady] = useState(false);

  useEffect(() => {
    // No remote SDK/scene request or capability probing when the license-gated flag is off.
    if (!ENABLED || !root.current) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const forced = window.matchMedia("(forced-colors: active)");
    const touch = window.matchMedia("(max-width: 700px), (pointer: coarse)");
    let intersects = false;
    let capable: boolean | undefined;
    const sync = () => {
      const permitted = !reduced.matches && !forced.matches;
      const inView = intersects && !document.hidden;
      setVisible(inView);
      if (!permitted) { setAllowed(false); setReady(false); return; }
      if (!inView) {setReady(false);return;}
      if (capable === undefined) capable = supportsWebGL2();
      setAllowed(capable);
      setMobile(touch.matches);
    };
    const observer = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(entries => { intersects = entries[0]?.isIntersecting ?? false; sync(); }, {threshold:0.01})
      : null;
    if (observer) observer.observe(root.current);
    // If IntersectionObserver is unavailable use the static fallback, not a permanent background loop.
    reduced.addEventListener("change",sync);forced.addEventListener("change",sync);
    touch.addEventListener("change",sync);document.addEventListener("visibilitychange",sync);
    sync();
    return () => {
      observer?.disconnect();
      reduced.removeEventListener("change",sync);forced.removeEventListener("change",sync);
      touch.removeEventListener("change",sync);document.removeEventListener("visibilitychange",sync);
    };
  },[]);

  useEffect(() => {
    if (!allowed || !visible || failed || Scene) return;
    let cancelled = false;
    loadScene().then(component => { if (!cancelled) setScene(() => component); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  },[allowed,visible,failed,Scene]);

  useEffect(() => {
    if (!allowed || !visible || failed || ready || !Scene) return;
    // A failed third-party fetch must not leave the hero in an indefinite loading state.
    const timer = window.setTimeout(() => { setFailed(true); setReady(false); }, 12000);
    return () => window.clearTimeout(timer);
  },[allowed,visible,failed,ready,Scene]);

  useEffect(() => {
    if (!root.current || !allowed) return;
    const node = root.current;
    const lost = (event: Event) => { event.preventDefault(); setFailed(true); setReady(false); };
    // Context loss does not bubble; capture the event on the decorative scene container.
    node.addEventListener("webglcontextlost",lost,true);
    return () => node.removeEventListener("webglcontextlost",lost,true);
  },[allowed]);

  // Decorative only. Existing semantic HTML, CTAs, focus order and advisor card are independent.
  // Unmount when hidden/reduced motion to release the SDK scene via its own teardown.
  return <div className="rh-unicorn-hero" ref={root} aria-hidden="true" data-ready={ready && visible && allowed && !failed}>
    {ENABLED && allowed && visible && !failed && Scene && <Scene
      projectId={PROJECT_ID}
      width="100%" height="100%" style={{position:"absolute",inset:0}}
      scale={mobile ? 0.65 : 1} dpi={mobile ? 1 : 1.5} fps={30}
      lazyLoad={false} production={true} paused={!visible}
      variables={VARIABLES} sceneRef={scene}
      placeholder={<div className="rh-unicorn-static"/>}
      onLoad={value => {
        // Unsupported WebGL can resolve to a fallback object without the public scene methods.
        if(typeof value.getVariableManifest!=="function") {setFailed(true);return;}
        setReady(true);
      }}
      onError={()=>{setFailed(true);setReady(false);}}
    />}
  </div>;
}
