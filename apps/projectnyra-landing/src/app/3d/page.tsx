import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LandingNavigation } from "../../components/LandingNavigation";
import styles from "./spatial.module.css";
import { SpatialConstellation } from "../../components/SpatialConstellation";

export const metadata: Metadata = {
  title: "Project Nyra | Workflow overview",
  description: "A concise, accessible overview of Project Nyra’s intended workflow.",
  alternates: { canonical: "https://projectnyra.com/3d/" },
};

const scenes = [
  { image: "nyra-identity.webp", label: "Lead intake", copy: "Bring leads into one workspace.", art: "Canonical September identity portrait" },
  { image: "nyra-operational.webp", label: "Pipeline", copy: "Follow the intended workflow from first contact to closing.", art: "Operational jumpsuit reference" },
  { image: "nyra-eye.webp", label: "Compliance review", copy: "Track consent and keep a human in the loop.", art: "Canonical violet-eye detail" },
  { image: "nyra-turnaround.webp", label: "Broker workspace", copy: "Return to the files, tasks, and conversations that need you.", art: "Five-view character geometry reference" },
];

export default function SpatialLanding() {
  return (
    <>
      <LandingNavigation view="overview" />
      <main id="main-content" tabIndex={-1} className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p>Project Nyra / workflow overview</p>
          <h1>The neural command deck for modern brokers.</h1>
          <p>Project Nyra is being built as an AI-assisted mortgage operations workspace, from lead intake to closing, with the broker in control. This overview is illustrative, not a live dashboard.</p>
        <div className={styles.heroActions}><Link href="/" className="landing-button app-link">Enter cinematic experience ↗</Link><Link href="#workflow-tour" className="landing-button secondary-link">Explore workflow ↓</Link></div>
        </div>
        <SpatialConstellation />
      </header>
      <section className="mx-auto max-w-5xl px-5 py-20 sm:px-8" aria-labelledby="overview-goals">
        <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">Design goals</p>
        <h2 id="overview-goals" className="mt-3 text-3xl font-black tracking-tight">Built around how brokers work.</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {[
            ["Lead intelligence", "Organize inbound inquiries and prioritize broker follow-up."],
            ["Pipeline visibility", "Plan and manage steps from first contact to closing."],
            ["Compliance review", "Keep consent and review checkpoints visible, with a broker making decisions."],
            ["Privacy-conscious design", "Designed around access-controlled workflows and private routing for sensitive operations."],
          ].map(([title,desc])=><article key={title} className="rounded-xl border border-indigo-300/15 bg-[#151224] p-5"><h3 className="font-bold">{title}</h3><p className="mt-2 text-[#c9c3dc]">{desc}</p></article>)}
        </div>
      </section>
      <section id="workflow-tour" aria-label="Workflow tour" className={styles.scenes}>
        {scenes.map(({ image, label, copy, art }, index) => (
          <article key={image} className={styles.scene}>
            <div className={styles.art}>
              <Image unoptimized src={`/cinematic/canon/${image}`} fill sizes="(max-width: 42rem) 90vw, 45vw" loading={index < 2 ? "eager" : "lazy"} alt="" />
            </div>
            <div className={styles.caption}>
              <p aria-hidden>{String(index + 1).padStart(2, "0")}</p>
              <h2>{label}</h2>
              <p>{copy}</p><p className={styles.artCredit}>{art} · 2D reference artwork</p>
            </div>
          </article>
        ))}
      </section>
      <div className={styles.nextStep}>
        <Link href="/" className="landing-button secondary-link">Return to the cinematic experience</Link>
        <a href="https://ratehunter.net" className="landing-button secondary-link">Visit RateHunter</a>
      </div>
      </main>
    </>
  );
}

