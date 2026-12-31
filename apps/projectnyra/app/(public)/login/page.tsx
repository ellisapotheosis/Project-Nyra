import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { BrokerSessionPanel } from "@/components/broker-session-panel";
import styles from "./login.module.css";

export const metadata: Metadata = {
  title: "Operator Login | Project Nyra",
  description: "Sign in to your existing Project Nyra operator session.",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <section className={styles.deck} aria-labelledby="login-title">
      <div aria-hidden="true" className={styles.geometry}>
        <span className={styles.orbit} /><span className={styles.orbit} /><span className={styles.orbit} />
        <div className={styles.horizon} />
      </div>
      <div className={styles.intro}>
        <p className={styles.kicker}><span /> PROJECT NYRA / OPERATOR ACCESS</p>
        <h1 id="login-title">Enter the<br /><span className={styles.highlight}>command deck.</span></h1>
        <p className={styles.description}>One workspace for broker operations. Authenticate with your existing operator account; access to live data still requires independent server verification.</p>
        <p className={styles.boundary}><ShieldCheck aria-hidden="true" /> Memory-only session · no public sign-up</p>
        <Link href="/" className={styles.returnLink}>Return to workspace</Link>
      </div>
      <div className={styles.session}>
        <BrokerSessionPanel />
      </div>
    </section>
  );
}
