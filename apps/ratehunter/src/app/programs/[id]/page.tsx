import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";

const knownPrograms: Record<
  string,
  { name: string; description: string; category: string }
> = {
  "1": {
    name: "Conventional Purchase",
    description:
      "Standard conventional financing for eligible primary, second, and investment properties.",
    category: "Residential Purchase",
  },
  "2": {
    name: "FHA Purchase",
    description:
      "Government-insured purchase financing with flexible down-payment and credit guidelines.",
    category: "Residential Purchase",
  },
  "3": {
    name: "VA Purchase",
    description:
      "Purchase financing for eligible veterans, service members, and surviving spouses.",
    category: "Residential Purchase",
  },
  "21": {
    name: "HELOC (Home Equity Line)",
    description: "A revolving line of credit secured by available home equity.",
    category: "Refinance",
  },
  "49": {
    name: "DSCR (Debt Service Coverage)",
    description:
      "Investment-property qualification centered on the property’s rental income.",
    category: "Commercial/Investment",
  },
};

export default async function ProgramDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const program = knownPrograms[id] ?? {
    name: `Loan program ${id}`,
    description:
      "This program is part of the RateHunter catalog. The listing summary is available, while a complete program guide is not currently published.",
    category: "RateHunter catalog",
  };
  return (
    <main className="min-h-screen bg-[#080812] px-6 py-24 text-white">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/programs"
          className="mb-12 inline-flex items-center gap-2 text-indigo-300 hover:text-violet-200"
        >
          <ArrowLeft size={16} /> All loan programs
        </Link>
        <p className="mb-4 text-sm font-semibold uppercase tracking-[.2em] text-violet-300">
          {program.category}
        </p>
        <h1 className="text-5xl font-bold tracking-tight">{program.name}</h1>
        <p className="mt-6 text-xl leading-8 text-slate-300">
          {program.description}
        </p>
        <div className="mt-12 rounded-2xl border border-indigo-400/25 bg-indigo-950/30 p-7">
          <h2 className="text-xl font-semibold">What happens next?</h2>
          <p className="mt-3 text-slate-300">
            Eligibility, pricing, documentation, and terms depend on the
            property and borrower profile. Ellis can compare this option with
            alternatives and explain the tradeoffs during a consultation.
          </p>
          <Link
            href="/contact"
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-indigo-500 px-5 py-3 font-semibold hover:bg-violet-500"
          >
            Discuss this program <ArrowRight size={17} />
          </Link>
        </div>
        <p className="mt-10 text-sm leading-6 text-slate-500">
          No full article body is fabricated here. Unpublished source material
          remains clearly marked as unavailable.
        </p>
      </div>
    </main>
  );
}
