import { ArrowUpRight, Bot } from "lucide-react";
import Link from "next/link";

export function LandingNavigation({ view }: { view: "classic" | "spatial" }) {
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="relative z-10 border-b border-white/10 bg-[#0b0917]/95">
        <nav aria-label="Project Nyra views" className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-3 font-bold tracking-tight">
            <span className="flex size-8 items-center justify-center rounded-xl border border-indigo-300/35 bg-indigo-500/20 text-indigo-200">
              <Bot size={19} aria-hidden="true" />
            </span>
            Project Nyra
          </Link>
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
            <Link href="/" aria-current={view === "classic" ? "page" : undefined} className="view-link">Classic</Link>
            <Link href="/3d" aria-current={view === "spatial" ? "page" : undefined} className="view-link">Spatial</Link>
            <Link href="/cinematic/" className="view-link">Cinematic</Link>
            <a href="https://app.projectnyra.com" className="view-link app-link">Broker workspace <ArrowUpRight size={14} aria-hidden="true" /></a>
          </div>
        </nav>
      </header>
    </>
  );
}
