import type { Metadata } from "next";
import Link from "next/link";
import { CinematicAnimatic } from "./CinematicAnimatic";
import styles from "./cinematic.module.css";

export const metadata: Metadata = {
  title: "Project Nyra | Override Cinematic Preview",
  description: "An illustrated, scroll-driven concept for Nyra's future character-led experience.",
  robots: {index:false,follow:false},
};

export default function CinematicPreview() {
  return (
    <div className={styles.page}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className={styles.header}>
        <nav aria-label="Project Nyra preview" className={styles.nav}>
          <Link href="/" className={styles.logo}><span aria-hidden="true">◇</span> PROJECT <b>NYRA</b></Link>
          <div className={styles.links}>
            <Link href="/">Classic</Link>
            <Link href="/3d/">Spatial</Link>
            <a href="https://app.projectnyra.com">Broker workspace ↗</a>
          </div>
        </nav>
      </header>
      <main id="main-content" tabIndex={-1}>
        <section className={styles.intro} aria-labelledby="experience-heading">
          <div className={styles.introContent}>
          <p className={styles.kicker}><span aria-hidden="true"/> PROJECT NYRA / CINEMATIC CONCEPT</p>
          <h1 id="experience-heading">Reality is a protocol.<br/><span>She is the override.</span></h1>
          <p className={styles.lede}>Meet Nyra, the character-led interface for a broker-controlled, AI-assisted mortgage operations workspace in development.</p>
          <div className={styles.introActions}>
            <a className={styles.primaryButton} href="#awaken">Enter the experience <span aria-hidden="true">↓</span></a>
            <Link className={styles.secondaryButton} href="/">Open classic site ↗</Link>
          </div>
          <p className={styles.subtle}>Interactive animatic preview · The final skeletal 3D character is not yet built.</p>
          </div>
          <div className={styles.introArt} aria-hidden="true"><span>OVERRIDE OPERATIVE / CONCEPT FRAME</span></div>
        </section>
        <CinematicAnimatic />
        <section className={styles.end}>
          <p className={styles.kicker}>THE HUMAN STAYS IN CONTROL</p>
          <h2>Explore Project Nyra.</h2>
          <p>Follow the development of the command deck or visit RateHunter for mortgage inquiries.</p>
          <div className={styles.introActions}>
            <a className={styles.primaryButton} href="https://app.projectnyra.com">Broker workspace ↗</a>
            <a className={styles.secondaryButton} href="https://ratehunter.net">Visit RateHunter ↗</a>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>Project Nyra · Cinematic design preview · Not a live dashboard</footer>
    </div>
  );
}
