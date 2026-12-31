import Link from "next/link";
import { ArrowLeft, Mail, Phone } from "lucide-react";

export default function ContactPage() {
  return (
    <main className="min-h-screen bg-[#080812] px-6 py-24 text-white">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="mb-12 inline-flex items-center gap-2 text-indigo-300 hover:text-violet-200"
        >
          <ArrowLeft size={16} /> Back to RateHunter
        </Link>
        <p className="mb-4 text-sm font-semibold uppercase tracking-[.2em] text-violet-300">
          Private consultation
        </p>
        <h1 className="text-5xl font-bold tracking-tight">
          Let&apos;s find the right next move.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-300">
          Call or email Ellis to discuss a purchase, refinance, home equity, or
          investment scenario. An initial conversation is informational; it is
          not a loan application or commitment to lend.
        </p>
        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          <a
            href="tel:+19494499570"
            className="rounded-2xl border border-indigo-400/30 bg-indigo-950/40 p-6 transition hover:border-violet-300/70"
          >
            <Phone className="mb-4 text-violet-300" />
            <strong className="block text-lg">+1 (949) 449-9570</strong>
            <span className="text-sm text-slate-400">
              Preferred contact method
            </span>
          </a>
          <a
            href="mailto:Ellisandersen@ratehunter.net"
            className="rounded-2xl border border-indigo-400/30 bg-indigo-950/40 p-6 transition hover:border-violet-300/70"
          >
            <Mail className="mb-4 text-violet-300" />
            <strong className="block break-words text-lg">
              Ellisandersen@ratehunter.net
            </strong>
            <span className="text-sm text-slate-400">
              Do not send sensitive documents by email
            </span>
          </a>
        </div>
        <section className="mt-16 border-t border-white/10 pt-8 text-sm leading-7 text-slate-400">
          <h2 className="mb-3 text-lg font-semibold text-white">
            Licensing and disclosures
          </h2>
          <p>NMLS #1912260 · West Capital Lending NMLS #1566096.</p>
          <p>
            Rates, terms, program availability, and approval are subject to
            lender guidelines, property eligibility, and borrower
            qualifications. This site is for general education and does not
            constitute a loan offer or legal, tax, or financial advice.
          </p>
        </section>
      </div>
    </main>
  );
}
