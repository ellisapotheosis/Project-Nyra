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
  { image: "cs1", label: "Lead intake", copy: "Bring leads into one workspace." },
  { image: "cs2", label: "Pipeline", copy: "Know where every application stands." },
  { image: "cs3", label: "Compliance review", copy: "Track consent and keep a human in the loop." },
  { image: "cs4", label: "Broker workspace", copy: "Return to the files, tasks, and conversations that need you." },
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
          <p>An illustrated concept tour of the intended workflow from first contact to closing. Explore the constellation and four workflow stages below. This is not a live dashboard.</p>
        </div>
        <SpatialConstellation />
      </header>
      <section aria-label="Workflow tour" className={styles.scenes}>
        {scenes.map(({ image, label, copy }, index) => (
          <article key={image} className={styles.scene}>
            <div className={styles.art}>
              <Image unoptimized src={`/characters/${image}.png`} fill sizes="(max-width: 42rem) 90vw, 45vw" loading={index < 2 ? "eager" : "lazy"} alt="" />
            </div>
            <div className={styles.caption}>
              <p aria-hidden>{String(index + 1).padStart(2, "0")}</p>
              <h2>{label}</h2>
              <p>{copy}</p>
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
