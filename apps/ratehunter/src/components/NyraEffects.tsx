"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export function NyraEffects() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname === "/") return;
    const handleMouseMove = (e: MouseEvent) => {
      document.documentElement.style.setProperty("--cursor-x", `${e.clientX}px`);
      document.documentElement.style.setProperty("--cursor-y", `${e.clientY}px`);
    };

    const handleClick = (e: MouseEvent) => {
      const ripple = document.createElement("div");
      ripple.className = "nyra-ripple";
      ripple.style.left = `${e.clientX}px`;
      ripple.style.top = `${e.clientY}px`;
      document.body.appendChild(ripple);
      setTimeout(() => ripple.remove(), 650);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("click", handleClick);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("click", handleClick);
    };
  }, [pathname]);

  if (pathname === "/") return null;

  return (
    <>
      <div className="nyra-cursor-glow" />
      <div className="nyra-dot-grid" />
    </>
  );
}
