"use client";

import { useEffect, useRef, type CSSProperties } from "react";

const symbols = [
  { glyph: "⌂", label: "Home financing", angle: 0 },
  { glyph: "$", label: "Value and rates", angle: 120 },
  { glyph: "%", label: "Terms and savings", angle: 240 },
];

/** A lightweight, dependency-free 3D prism that tracks page scroll. */
export function CrystalCrosshair() {
  const root = useRef<HTMLDivElement>(null);
  const reducedMotion = useRef(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => {
      reducedMotion.current = media.matches;
    };
    updateMotion();
    media.addEventListener?.("change", updateMotion);

    let frame = 0;
    const update = () => {
      const element = root.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const progress = Math.max(
        0,
        Math.min(
          1,
          (window.innerHeight - rect.top) / (window.innerHeight + rect.height)
        )
      );
      const scrollTurn = reducedMotion.current ? 0 : progress * 42 - 21;
      element.style.setProperty("--crosshair-progress", progress.toFixed(4));
      element.style.setProperty("--crosshair-turn", `${scrollTurn}deg`);
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => {
      media.removeEventListener?.("change", updateMotion);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div
      ref={root}
      className="crystal-crosshair"
      aria-label="RateHunter financing compass"
    >
      <div className="crystal-crosshair__halo" aria-hidden="true" />
      <div className="crystal-crosshair__core" aria-hidden="true">
        <span className="crystal-crosshair__line crystal-crosshair__line--horizontal" />
        <span className="crystal-crosshair__line crystal-crosshair__line--vertical" />
        <span className="crystal-crosshair__house" aria-hidden="true">
          ⌂
        </span>
      </div>
      <div className="crystal-crosshair__rings" aria-hidden="true">
        <span className="crystal-crosshair__ring crystal-crosshair__ring--outer" />
        <span className="crystal-crosshair__ring crystal-crosshair__ring--middle" />
        <span className="crystal-crosshair__ring crystal-crosshair__ring--inner" />
      </div>
      {symbols.map((symbol) => (
        <span
          key={symbol.glyph}
          className="crystal-crosshair__symbol"
          style={{ "--symbol-angle": `${symbol.angle}deg` } as CSSProperties}
          title={symbol.label}
        >
          {symbol.glyph}
        </span>
      ))}
    </div>
  );
}
