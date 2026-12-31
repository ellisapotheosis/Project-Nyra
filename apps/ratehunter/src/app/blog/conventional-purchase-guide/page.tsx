import Link from "next/link";

export default function ConventionalGuidePage() {
  return (
    <main className="min-h-screen bg-[#0a1628] text-[#f5f0e8] pt-12">
      <nav aria-label="Resource navigation" className="mx-auto flex max-w-3xl flex-wrap items-center gap-4 px-4 text-sm text-[#c9a84c]">
        <Link href="/blog">← Mortgage education</Link>
        <Link href="/">RateHunter home</Link>
        <Link href="/#quote">Contact Ellis</Link>
      </nav>
      <article className="max-w-3xl mx-auto px-4 md:px-6 py-12">
        <p className="text-sm text-[#c9a84c] mb-3">Mortgage education · Purchase</p>
        <h1 className="text-4xl md:text-5xl font-bold mb-6">Conventional mortgages: down payment and comparing costs</h1>
        <p className="text-lg text-[#8899aa] leading-relaxed mb-10">A conventional mortgage is a home loan that is not insured or guaranteed by a federal agency. Requirements and offers vary. This guide is for education, not a current rate quote, commitment to lend or eligibility determination.</p>
        <div className="space-y-8 leading-relaxed">
          <section>
            <h2 className="text-2xl font-bold mb-3">Start with your down payment and cash reserves</h2>
            <p>Compare how different down payments affect the amount borrowed, cash needed at closing and ongoing costs. A conventional loan with a down payment below 20% generally requires mortgage insurance; ask how it would affect the specific offer. Keep other closing and homeownership expenses in your budget.</p>
          </section>
          <section>
            <h2 className="text-2xl font-bold mb-3">Look at more than the rate</h2>
            <p>Ask for a Loan Estimate that matches the loan amount and terms you are considering. Compare the monthly payment including applicable taxes and insurance, upfront charges, cash to close, and costs over your expected ownership period. Points and lender credits may change the trade-off between upfront and ongoing costs.</p>
          </section>
          <section>
            <h2 className="text-2xl font-bold mb-3">Compare loan types</h2>
            <p>Conventional, FHA and VA loans have different requirements and costs. Ask which options fit your property, finances and eligibility. Do not assume a particular down payment, rate, credit score or debt-to-income threshold will qualify you for an individual loan.</p>
          </section>
          <section>
            <h2 className="text-2xl font-bold mb-3">Independent consumer resources</h2>
            <p className="mb-3">The Consumer Financial Protection Bureau provides guides for reviewing loan choices and comparing offers:</p>
            <ul className="list-disc pl-6 space-y-2">
              <li><a className="text-[#c9a84c] underline" href="https://www.consumerfinance.gov/owning-a-home/prepare/determine-your-down-payment/">Determine your down payment</a></li>
              <li><a className="text-[#c9a84c] underline" href="https://www.consumerfinance.gov/owning-a-home/compare/compare-loan-estimates/">Compare and negotiate Loan Estimates</a></li>
              <li><a className="text-[#c9a84c] underline" href="https://www.consumerfinance.gov/owning-a-home/explore/">Explore loan choices</a></li>
            </ul>
          </section>
        </div>
        <section className="mt-12 rounded-xl border border-[#c9a84c]/20 bg-[#0f1f3d]/40 p-6 text-center">
          <h2 className="text-2xl font-bold mb-3">Discuss your scenario</h2>
          <p className="text-[#8899aa] mb-5">Contact Ellis to discuss your goals and possible financing options. Please do not send sensitive documents by ordinary email.</p>
          <Link href="/#quote" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#c9a84c] text-[#0a1628] px-8 py-3 font-semibold">Contact Ellis</Link>
        </section>
      </article>
    </main>
  );
}
