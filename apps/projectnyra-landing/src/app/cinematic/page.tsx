import type { Metadata } from "next";
import Link from "next/link";
import { CinematicAnimatic } from "./CinematicAnimatic";
import styles from "./cinematic.module.css";

export const metadata: Metadata = {
  title: "Project Nyra | Override Cinematic Preview",
  description: "An interactive, scroll-driven illustrated concept for Nyra's future character-led experience.",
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
          <p className={styles.wordmark} aria-hidden="true">PROJECT <span>NYRA</span></p>
          <h1 id="experience-heading">Reality is a protocol.<br/><span>She is the override.</span></h1>
          <p className={styles.lede}>Every call, text, email and voicemail carries intent. Project Nyra is being developed to help modern mortgage teams see those signals and turn them into broker-reviewed actions.</p>
          <div className={styles.introActions}>
            <a className={styles.primaryButton} href="#awaken">Enter the experience <span aria-hidden="true">↓</span></a>
            <Link className={styles.secondaryButton} href="/">Open classic site ↗</Link>
          </div>
          <p className={styles.subtle}>Interactive concept · Original Nyra character art, animated 3D environment. The skeletal character is not yet built.</p>
          </div>
          <div className={styles.introArt} role="img" aria-label="Nyra's original September character identity portrait: silver-lilac hair, neural crown and violet eyes. Illustration, not a 3D character.">
            <div className={styles.heroRings} aria-hidden="true"/>
            <span>NYRA / IDENTITY ANCHOR<br/>ORIGINAL CHARACTER ART · SEPT 2026</span>
          </div>
        </section>
        <CinematicAnimatic />
        <section className={styles.end}>
          <p className={styles.kicker}>THE HUMAN STAYS IN CONTROL</p>
          <h2>Stop missing the moments that matter.</h2>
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
