import { ArrowRight, Brain, Shield, ClipboardList, TrendingUp } from "lucide-react";
import Link from "next/link";
import { LandingNavigation } from "../components/LandingNavigation";

const FEATURES = [
  { icon: Brain, title: "Lead intelligence", desc: "Organize inbound inquiries and prioritize broker follow-up." },
  { icon: ClipboardList, title: "Compliance review", desc: "Keep consent and review checkpoints visible, with a broker making the decisions." },
  { icon: TrendingUp, title: "Pipeline visibility", desc: "Plan and manage the steps from first conversation to closing." },
  { icon: Shield, title: "Privacy-conscious design", desc: "Designed around access-controlled workflows and private routing for sensitive operations." },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#090812] text-[#f4f2fc]">
      <LandingNavigation view="classic" />
      <main id="main-content" tabIndex={-1} className="relative overflow-hidden">
        <section className="hero-grid relative px-5 py-20 sm:px-8 sm:py-28 lg:py-36">
          <div className="relative mx-auto max-w-5xl">
            <p className="inline-flex rounded-full border border-indigo-300/25 bg-indigo-500/10 px-4 py-2 text-xs font-bold tracking-widest text-indigo-200 uppercase">Mortgage operations · Project Nyra</p>
            <h1 className="mt-7 max-w-4xl text-[clamp(2.75rem,7.5vw,6.5rem)] font-black leading-[1.02] tracking-[-.055em]">
              The neural <span className="bg-linear-to-r from-indigo-300 via-violet-300 to-teal-200 bg-clip-text text-transparent">command deck</span> for modern brokers.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-[#c9c3dc] sm:text-xl">
              Project Nyra is being built as an AI-assisted mortgage operations workspace, from lead intake to closing, with the broker in control.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="https://app.projectnyra.com" className="landing-button app-link">Enter command deck <ArrowRight size={18} aria-hidden="true" /></a>
              <Link href="/3d" className="landing-button secondary-link">Explore spatial view <ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-[#b9afd0]">Looking for a mortgage? <a href="https://ratehunter.net" className="text-indigo-200 underline underline-offset-4">Visit RateHunter</a>.</p>
          </div>
        </section>
        <section aria-labelledby="workflow-heading" className="border-y border-white/10 bg-white/[.025] px-5 py-10 sm:px-8">
          <div className="mx-auto max-w-5xl">
            <h2 id="workflow-heading" className="text-sm font-bold uppercase tracking-[.18em] text-indigo-200">One connected workflow</h2>
            <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {["Lead intake", "Broker pipeline", "Compliance review", "Closing"].map((label, i) => (
                <li key={label} className="flex items-center gap-3 border-l border-indigo-300/35 pl-4">
                  <span className="font-mono text-sm text-indigo-300">0{i + 1}</span>
                  <span className="font-semibold">{label}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section aria-labelledby="features-heading" className="mx-auto max-w-5xl px-5 py-20 sm:px-8 sm:py-24">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-indigo-300">Design goals</p>
          <h2 id="features-heading" className="mt-3 max-w-2xl text-3xl font-black tracking-tight sm:text-5xl">Built around how brokers work.</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {FEATURES.map(({ icon: Icon, title, desc }) => (
              <article key={title} className="rounded-2xl border border-indigo-300/15 bg-[#151224] p-6 sm:p-8">
                <Icon size={24} className="mb-4 text-indigo-300" aria-hidden="true" />
                <h3 className="text-xl font-bold">{title}</h3>
                <p className="mt-3 leading-relaxed text-[#c9c3dc]">{desc}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="mx-auto max-w-5xl px-5 pb-20 sm:px-8" aria-labelledby="next-heading">
          <div className="rounded-3xl border border-indigo-300/25 bg-[#151224] p-8 sm:p-12">
            <h2 id="next-heading" className="text-3xl font-black tracking-tight sm:text-4xl">Explore the Nyra workspace.</h2>
            <p className="mt-3 max-w-xl text-[#c9c3dc]">Choose the broker workspace or take an illustrated tour of the intended workflow.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="https://app.projectnyra.com" className="landing-button app-link">Broker workspace <ArrowRight size={16} aria-hidden="true" /></a>
              <Link href="/3d" className="landing-button secondary-link">Spatial tour</Link>
            </div>
          </div>
        </section>
      </main>
      <footer className="border-t border-white/10 px-5 py-8 text-center text-xs leading-relaxed text-[#b9afd0]">
        © 2026 Project Nyra · Ellis Andersen · West Capital Lending · NMLS 1912260 · DRE 02196940
      </footer>
    </div>
  );
}
