import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import styles from "./spatial.module.css";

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
    <main className={styles.page}>
      <nav aria-label="Project Nyra views" className={styles.nav}>
        <Link href="/">← Classic view</Link>
        <a href="https://app.projectnyra.com">Open broker workspace ↗</a>
      </nav>
      <header className={styles.hero}>
        <p>Project Nyra / spatial view</p>
        <h1>See the whole pipeline.</h1>
        <p>Explore the steps from first contact to closing, without leaving the broker in the dark.</p>
      </header>
      <section aria-label="Workflow tour" className={styles.scenes}>
        {scenes.map(({ image, label, copy }, index) => (
          <article key={image} className={styles.scene}>
            <div className={styles.art}>
              <Image unoptimized src={`/characters/${image}.png`} fill sizes="(max-width: 42rem) 90vw, 45vw" alt="" />
            </div>
            <div className={styles.caption}>
              <p aria-hidden>{String(index + 1).padStart(2, "0")}</p>
              <h2>{label}</h2>
              <p>{copy}</p>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
