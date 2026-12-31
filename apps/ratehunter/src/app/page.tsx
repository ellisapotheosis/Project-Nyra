"use client";

import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  DollarSign,
  House,
  Mail,
  Phone,
  Shield,
  TrendingUp,
} from "lucide-react";
import "./classic-landing.css";
import { CrystalCrosshair } from "@/components/CrystalCrosshair";
import { IndigoDispersionButton } from "@/components/ui/indigo-dispersion-button";

const contact = {
  phone: "+1 (949) 449-9570",
  phoneHref: "tel:+19494499570",
  email: "Ellisandersen@ratehunter.net",
  emailHref: "mailto:Ellisandersen@ratehunter.net",
};

const conversationTopics = [
  { title: "Explore", description: "Start with your financing goal." },
  {
    title: "Compare",
    description: "Review available loan options and tradeoffs.",
  },
  {
    title: "Plan",
    description: "Discuss the documents and next steps for your situation.",
  },
];
const loanTypes = [
  {
    icon: House,
    label: "Purchase",
    description: "Conventional, FHA, VA, Jumbo",
  },
  {
    icon: TrendingUp,
    label: "Refinance",
    description: "Rate-term, cash-out, HELOC",
  },
  {
    icon: Building2,
    label: "Residential",
    description: "Single family, multi-unit",
  },
  {
    icon: Shield,
    label: "Commercial",
    description: "Investment & business lending",
  },
  {
    icon: DollarSign,
    label: "Construction",
    description: "New builds & renovations",
  },
  {
    icon: Clock,
    label: "Timing",
    description: "Discuss your preferred closing timeline",
  },
];
const process = [
  { label: "Info", description: "Tell us your scenario" },
  { label: "Hunt", description: "Explore available loan options" },
  { label: "Compare", description: "Review rates, costs and terms" },
  { label: "Lock", description: "Discuss a rate lock, if applicable" },
  { label: "Close", description: "Review closing requirements and timing" },
];
const firstCallChecklist = [
  { title: "Your goal", description: "Purchase, refinance, or home equity." },
  {
    title: "Property location",
    description: "The state and county, if you know them.",
  },
  {
    title: "Approximate amount",
    description: "A rough purchase price or current property value.",
  },
  { title: "Your timing", description: "When you would like to move forward." },
];

export default function Home() {
  return (
    <div className="rh-classic">
      <a className="rh-skip" href="#main-content">
        Skip to content
      </a>
      <header className="rh-header">
        <div className="rh-wrap rh-nav-wrap">
          <Link href="/" aria-label="RateHunter home" className="rh-brand">
            <span className="rh-wordmark" aria-hidden="true">
              RATE<span>HUNTER</span>
            </span>
          </Link>
          <nav aria-label="Main navigation" className="rh-navigation">
            <a href="#services">Services</a>
            <Link href="/programs">Programs</Link>
            <Link href="/blog">Blog</Link>
            <Link href="/contact">Contact</Link>
          </nav>
          <a
            className="rh-button rh-button-outline rh-header-cta"
            href="#quote"
          >
            Consult <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        <section className="rh-hero" aria-labelledby="hero-heading">
          <div className="rh-wrap rh-hero-grid">
            <div className="rh-hero-copy">
              <p className="rh-eyebrow">
                <span aria-hidden="true" /> Purchase / Refinance / Home equity
              </p>
              <h1 id="hero-heading">HUNT FOR THE RIGHT LOAN</h1>
              <p className="rh-hero-subtitle">
                Explore mortgage options with your goals in mind.
              </p>
              <div className="rh-actions">
                <IndigoDispersionButton
                  onClick={() =>
                    document
                      .getElementById("quote")
                      ?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  Discuss Your Loan
                </IndigoDispersionButton>
                <a href="#services" className="rh-button rh-button-outline">
                  Explore loan options
                </a>
              </div>
            </div>
            <div className="rh-hero-prism" aria-hidden="true">
              <CrystalCrosshair />
            </div>
            <figure className="rh-advisor">
              <div className="rh-portrait">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/carrd-assets/images/ellis-portrait.jpg"
                  alt="Ellis Andersen"
                  width="840"
                  height="840"
                  fetchPriority="high"
                />
              </div>
              <figcaption>
                <div>
                  <p className="rh-eyebrow">Your point of contact</p>
                  <p className="rh-advisor-name">Ellis Andersen</p>
                  <p className="rh-advisor-company">West Capital Lending</p>
                </div>
                <a
                  className="rh-contact-icon"
                  href={contact.phoneHref}
                  aria-label="Call Ellis directly"
                >
                  <Phone size={22} aria-hidden="true" />
                </a>
              </figcaption>
            </figure>
          </div>
        </section>

        <section
          className="rh-conversation"
          aria-label="Your mortgage conversation"
        >
          <div className="rh-wrap">
            <ol className="rh-topics">
              {conversationTopics.map((topic, i) => (
                <li key={topic.title}>
                  <span className="rh-index" aria-hidden="true">
                    0{i + 1}
                  </span>
                  <div>
                    <h2>{topic.title}</h2>
                    <p>{topic.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          id="services"
          aria-labelledby="services-heading"
          className="rh-section rh-paper"
        >
          <div className="rh-wrap">
            <div className="rh-section-heading">
              <div>
                <p className="rh-eyebrow">
                  <span aria-hidden="true" /> Lending options
                </p>
                <h2 id="services-heading">Mortgage Solutions</h2>
              </div>
              <Link className="rh-text-link" href="/programs">
                Explore loan programs{" "}
                <ArrowRight size={20} aria-hidden="true" />
              </Link>
            </div>
            <ul className="rh-services">
              {loanTypes.map((loan) => (
                <li key={loan.label}>
                  <loan.icon size={25} strokeWidth={1.7} aria-hidden="true" />
                  <h3>{loan.label}</h3>
                  <p>{loan.description}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section
          aria-labelledby="process-heading"
          className="rh-section rh-process"
        >
          <div className="rh-wrap">
            <p className="rh-eyebrow">
              <span aria-hidden="true" /> From conversation to closing
            </p>
            <h2 id="process-heading">The RateHunter Process</h2>
            <ol className="rh-steps">
              {process.map((item, i) => (
                <li key={item.label}>
                  <span className="rh-step-number" aria-hidden="true">
                    0{i + 1}
                  </span>
                  <h3>{item.label}</h3>
                  <p>{item.description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          id="first-call"
          aria-labelledby="first-call-heading"
          className="rh-section rh-first-call rh-paper"
        >
          <div className="rh-wrap rh-checklist-grid">
            <div>
              <p className="rh-eyebrow">
                <span aria-hidden="true" /> Start here
              </p>
              <h2 id="first-call-heading">
                What to have ready for a first call
              </h2>
              <p className="rh-section-intro">
                A few rough details can help guide the conversation. No
                application or documents are needed for an initial discussion.
              </p>
              <a href={contact.phoneHref} className="rh-button rh-button-ink">
                <Phone size={18} aria-hidden="true" /> Call Ellis
              </a>
              <p className="rh-disclaimer">
                Loan availability, terms and timing vary by situation and lender
                requirements.
              </p>
            </div>
            <ul className="rh-checklist">
              {firstCallChecklist.map((item) => (
                <li key={item.title}>
                  <CheckCircle2
                    size={24}
                    strokeWidth={1.6}
                    aria-hidden="true"
                  />
                  <div>
                    <h3>{item.title}</h3>
                    <p>{item.description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section
          id="quote"
          aria-labelledby="quote-heading"
          className="rh-section rh-contact"
        >
          <div className="rh-wrap rh-contact-grid">
            <div>
              <p className="rh-eyebrow">
                <span aria-hidden="true" /> Get in touch
              </p>
              <h2 id="quote-heading">Discuss Your Mortgage Options</h2>
              <p className="rh-section-intro">
                Talk with Ellis about your purchase, refinance, or HELOC
                options.
              </p>
            </div>
            <div className="rh-contact-panel">
              <a href={contact.phoneHref} className="rh-button rh-button-gold">
                <Phone size={20} aria-hidden="true" /> Call {contact.phone}
              </a>
              <a
                href={contact.emailHref}
                className="rh-button rh-button-outline"
              >
                <Mail size={20} aria-hidden="true" /> Email Ellis
              </a>
              <p>
                Calling is the preferred way to get in touch. Please do not send
                loan documents, Social Security numbers, or other sensitive
                information by ordinary email.
              </p>
            </div>
          </div>
        </section>
      </main>
      <footer id="contact" className="rh-footer">
        <div className="rh-wrap">
          <div className="rh-footer-grid">
            <div className="rh-footer-brand">
              <Link href="/" aria-label="RateHunter home">
                <span className="rh-wordmark" aria-hidden="true">
                  RATE<span>HUNTER</span>
                </span>
              </Link>
              {/* Retain the existing illustrated logo as a decorative brand mark. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/ratehunter-footer-logo.png"
                alt=""
                width="420"
                height="100"
              />
              <p>
                Explore mortgage options for purchase, refinance, and home
                equity.
              </p>
            </div>
            <div>
              <h2>Resources</h2>
              <ul>
                <li>
                  <Link href="/programs">Loan Programs</Link>
                </li>
                <li>
                  <Link href="/blog">Blog</Link>
                </li>
                <li>
                  <a href="#first-call">First call checklist</a>
                </li>
              </ul>
            </div>
            <div>
              <h2>Contact</h2>
              <ul>
                <li>
                  <a href={contact.phoneHref}>{contact.phone}</a>
                </li>
                <li>
                  <a href={contact.emailHref}>{contact.email}</a>
                </li>
              </ul>
            </div>
            <div>
              <h2>Social</h2>
              <ul>
                <li>
                  <a href="https://linkedin.com/in/ellisandersen">LinkedIn</a>
                </li>
                <li>
                  <a href="https://instagram.com/ellisapotheosis">Instagram</a>
                </li>
              </ul>
            </div>
          </div>
          <div className="rh-footer-legal">
            <p>© 2026 RateHunter. All rights reserved.</p>
            <p>NMLS #1912260 | West Capital Lending NMLS #1566096</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
