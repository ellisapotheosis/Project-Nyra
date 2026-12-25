"use client";

import { useEffect } from "react";

export function NyraEffects() {
  useEffect(() => {
    const enabled = window.matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)");
    const ripples = new Map<HTMLElement, number>();

    const move = (event: MouseEvent) => {
      const style = document.documentElement.style;
      style.setProperty("--cursor-x", `${event.clientX}px`);
      style.setProperty("--cursor-y", `${event.clientY}px`);
    };

    const click = (event: MouseEvent) => {
      if (event.detail === 0) return; // Keyboard activation needs no pointer effect.
      const ripple = document.createElement("div");
      ripple.className = "nyra-ripple";
      ripple.setAttribute("aria-hidden", "true");
      ripple.style.left = `${event.clientX}px`;
      ripple.style.top = `${event.clientY}px`;
      document.body.appendChild(ripple);
      ripples.set(ripple, window.setTimeout(() => {
        ripple.remove();
        ripples.delete(ripple);
      }, 650));
    };

    const cleanup = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("click", click);
      for (const [node, timer] of ripples) {
        window.clearTimeout(timer);
        node.remove();
      }
      ripples.clear();
    };

    const sync = () => {
      cleanup();
      if (enabled.matches) {
        window.addEventListener("mousemove", move, { passive: true });
        window.addEventListener("click", click);
      }
    };
    sync();
    enabled.addEventListener("change", sync);
    return () => {
      enabled.removeEventListener("change", sync);
      cleanup();
    };
  }, []);

  return <div className="nyra-cursor-glow" aria-hidden="true" />;
}
