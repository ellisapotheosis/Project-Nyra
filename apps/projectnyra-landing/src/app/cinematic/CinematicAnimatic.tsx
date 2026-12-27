"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { scrollSample, chapters } from "./timeline.mjs";
import styles from "./cinematic.module.css";

const CinematicDeck=dynamic(()=>import("./CinematicDeck"),{ssr:false});

export function CinematicAnimatic() {
  const chapterRefs = useRef<(HTMLElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const [seconds,setSeconds]=useState(0);
  const [deckEnabled,setDeckEnabled]=useState(false);
  const [deckStatus,setDeckStatus]=useState<"loading"|"environment"|"character"|"unavailable">("loading");
  const updateDeckStatus=useCallback((status:typeof deckStatus)=>{setDeckStatus(status);if(status==="unavailable")setDeckEnabled(false);},[]);
  const [enhanced, setEnhanced] = useState(false);
  const [motion, setMotion] = useState(true);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => {setMotion(!preference.matches); if(preference.matches)setDeckEnabled(false);};
    updatePreference();
    preference.addEventListener("change", updatePreference);
    let frame = 0;
    const update = () => {
      frame = 0;
      const tops = chapterRefs.current.map((section) => section?.getBoundingClientRect().top ?? Infinity);
      const sample=scrollSample(tops,window.innerHeight * 0.44,chapterRefs.current.at(-1)?.getBoundingClientRect().bottom ?? Infinity);
      setActive(sample.index);setSeconds(sample.seconds);
    };
    const requestUpdate = () => {
      if (!frame && !document.hidden) frame = window.requestAnimationFrame(update);
    };
    setEnhanced(true);
    update();
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate, { passive: true });
    document.addEventListener("visibilitychange", requestUpdate);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      preference.removeEventListener("change", updatePreference);
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", requestUpdate);
      document.removeEventListener("visibilitychange", requestUpdate);
    };
  }, []);

  const current = chapters[active];
  return (
    <section aria-label="Nyra cinematic concept tour" className={styles.experience}
      data-deck={deckEnabled ? "on" : "off"} data-enhanced={enhanced ? "true" : "false"} data-motion={motion ? "on" : "off"}>
      <div className={styles.stickyScene}>
        <div className={styles.stageMeta}>
          <span className={styles.activeSignal}><span aria-hidden="true" /> {deckEnabled && deckStatus==="environment" ? "LIVE 3D ENVIRONMENT" : deckEnabled && deckStatus==="character" ? "LIVE 3D CHARACTER PREVIEW" : "STORYBOARD PREVIEW"}</span>
          <span className={styles.sceneNumber}>{String(active + 1).padStart(2, "0")} / 05</span>
        </div>
        <div className={styles.viewport} aria-hidden="true">
          {chapters.map((chapter, index) =>
            <div key={chapter.id} className={styles.sceneFrame}
              data-active={index === active ? "true" : "false"}
              style={{ backgroundPosition: chapter.frame }} />)}
          {deckEnabled && <div className={styles.deckContainer} data-ready={deckStatus==="environment"||deckStatus==="character"}><CinematicDeck seconds={seconds} onStatus={updateDeckStatus}/></div>}
          <div className={styles.vignette} />
          <div className={styles.stageTitle}>
            <span>PROJECT NYRA // OVERRIDE</span>
            <strong>{current.label}</strong>
          </div>
        </div>
        <div className={styles.progress} aria-hidden="true">
          {chapters.map((chapter, index) => <span key={chapter.id} data-active={index <= active ? "true" : "false"} />)}
        </div>
        <nav aria-label="Cinematic chapters" className={styles.chapterNav}>
          {chapters.map((chapter, index) =>
            <a key={chapter.id} href={"#" + chapter.id} aria-current={index === active ? "step" : undefined}>
              <span>{String(index + 1).padStart(2,"0")}</span>{chapter.label}
            </a>)}
        </nav>
        <div className={styles.previewNote}>
          <span role="status">{deckStatus==="unavailable" ? "3D unavailable. Storyboard retained." : deckEnabled && deckStatus==="loading" ? "Loading command deck…" : deckEnabled && deckStatus==="environment" ? "Live animated environment. Character rig pending." : deckEnabled && deckStatus==="character" ? "Animated character preview." : "Concept stills, not a rigged 3D character."}</span>
          {enhanced && motion && <button type="button" className={styles.motionButton} aria-pressed={deckEnabled} onClick={()=>{if(!deckEnabled)setDeckStatus("loading");setDeckEnabled(value=>!value);}}>{deckEnabled?"Return to storyboard":"Enable 3D command deck"}</button>}
          {enhanced && <button type="button" onClick={() => {if(motion)setDeckEnabled(false);setMotion(value=>!value);}} aria-pressed={motion}
            className={styles.motionButton}>{motion ? "Reduce transitions" : "Enable transitions"}</button>}
        </div>
      </div>
      <div className={styles.chapters}>
        {chapters.map((chapter, index) => (
          <article id={chapter.id} key={chapter.id} ref={node => { chapterRefs.current[index] = node; }}
            aria-labelledby={chapter.id + "-title"} className={styles.chapter}>
            <div className={styles.mobileFrame} aria-hidden="true" style={{backgroundPosition:chapter.frame}} />
            <p className={styles.eyebrow}>{chapter.eyebrow}</p>
            <h2 id={chapter.id + "-title"}>{chapter.title}</h2>
            <p className={styles.chapterDescription}>{chapter.description}</p>
            {chapter.id === "command" ? (
              <a className={styles.primaryButton} href="https://app.projectnyra.com">Explore broker workspace <span aria-hidden="true">↗</span></a>
            ) : (
              <a className={styles.nextLink} href={"#" + chapters[index+1].id}>
                Continue to {chapters[index+1].label} <span aria-hidden="true">↓</span>
              </a>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
