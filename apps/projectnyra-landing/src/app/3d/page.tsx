import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LandingNavigation } from "../../components/LandingNavigation";
import styles from "./spatial.module.css";
import { SpatialConstellation } from "../../components/SpatialConstellation";

export const metadata: Metadata = {
  title: "Project Nyra | Spatial view",
  description: "A spatial tour of Project Nyra’s lead intake, pipeline, and broker workspace.",
  alternates: { canonical: "https://projectnyra.com/3d" },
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
      <LandingNavigation view="spatial" />
      <main id="main-content" tabIndex={-1} className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p>Project Nyra / spatial view</p>
          <h1>See the whole pipeline.</h1>
          <p>Explore the geometry and Nyra’s original character artwork, then enter the interactive cinematic signal-routing concept. This is not a live dashboard or a completed character model.</p>
        <div className={styles.heroActions}><Link href="/cinematic/" className="landing-button app-link">Enter cinematic experience ↗</Link><Link href="#workflow-tour" className="landing-button secondary-link">Explore workflow ↓</Link></div>
        </div>
        <SpatialConstellation />
      </header>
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
        <Link href="/" className="landing-button secondary-link">Return to classic view</Link>
        <a href="https://ratehunter.net" className="landing-button secondary-link">Visit RateHunter</a>
      </div>
      </main>
    </>
  );
}
