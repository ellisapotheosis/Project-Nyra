import Link from "next/link";
import { IndigoAction } from "../../components/IndigoAction";
import { CinematicAnimatic } from "./CinematicAnimatic";
import styles from "./cinematic.module.css";

export function CinematicExperience() {
  return (
    <div className={styles.page}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className={styles.header}>
        <nav aria-label="Project Nyra" className={styles.nav}>
          <Link href="/" className={styles.logo}><span className={styles.brandMark} aria-hidden="true"/> PROJECT <b>NYRA</b></Link>
          <div className={styles.links}>
            <Link href="/" aria-current="page">Experience</Link>
            <Link href="/3d/">Overview</Link>
            <a href="https://app.projectnyra.com">Broker workspace ↗</a>
          </div>
        </nav>
      </header>
      <main id="main-content" tabIndex={-1}>
        <section className={styles.intro} aria-labelledby="experience-heading">
          <div className={styles.introContent}>
          <p className={styles.kicker}><span aria-hidden="true"/> PROJECT NYRA / INTELLIGENCE, ORCHESTRATED.</p>
          
          <h1 id="experience-heading">Reality is a protocol.<br/><span>She is the override.</span></h1>
          <p className={styles.lede}>Every call, text, email and voicemail carries intent. Project Nyra is being developed to help modern mortgage teams see those signals and turn them into broker-reviewed actions.</p>
          <div className={styles.introActions}>
            <IndigoAction className={styles.primaryButton} href="#awaken" effect="oil" shader>Enter the experience <span aria-hidden="true">↓</span></IndigoAction>
            <IndigoAction className={styles.secondaryButton} href="/3d/" effect="radar">Explore the workflow ↗</IndigoAction>
          </div>
          <p className={styles.subtle}>Interactive concept · Original Nyra character art, animated 3D environment. An animated character is in development; the artwork remains a concept preview.</p>
          </div>
          <div className={styles.introArt} role="img" aria-label="Nyra's original September character identity portrait: silver-lilac hair, neural crown and violet eyes. Illustration, not a 3D character.">
            <div className={styles.heroField} aria-hidden="true"><i/><i/><i/></div>
            <span>NYRA / IDENTITY ANCHOR<br/>ORIGINAL CHARACTER ART · SEPT 2026</span>
          </div>
        </section>
        <CinematicAnimatic />
        <section className={styles.end}>
          <p className={styles.kicker}>THE HUMAN STAYS IN CONTROL</p>
          <h2>Stop missing the moments that matter.</h2>
          <p>Project Nyra is being built around lead intake, broker pipeline, consent checkpoints and closing. Explore the workspace, or visit RateHunter for mortgage inquiries.</p>
          <div className={styles.introActions}>
            <IndigoAction className={styles.primaryButton} href="https://app.projectnyra.com" effect="mercury">Broker workspace ↗</IndigoAction>
            <a className={styles.secondaryButton} href="https://ratehunter.net">Visit RateHunter ↗</a>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>Project Nyra · Illustrative workflow · Not a live dashboard</footer>
    </div>
  );
}

