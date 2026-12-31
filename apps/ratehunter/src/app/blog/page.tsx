"use client";

import Link from "next/link";
import { Search, ArrowRight } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";

const topics = [
  ["FHA loan options", "Purchase", "Questions about FHA purchase eligibility, documentation and mortgage insurance."],
  ["VA loan options", "Purchase", "Questions about VA eligibility, costs and property requirements."],
  ["Cash-out refinance", "Refinance", "Questions about borrowing against home equity and comparing costs."],
  ["HELOC and home equity loans", "Refinance", "Questions about repayment, rates and the differences between home equity products."],
  ["Rate and term refinance", "Refinance", "Questions about comparing existing and proposed loan terms."],
  ["Bank statement loans", "Alternative", "Questions about self-employed income and documentation."],
  ["DSCR and investment property", "Investment", "Questions about rental cash flow and underwriting."],
  ["Hard money and renovation financing", "Investment", "Questions about total costs, timing and exit plans."],
  ["Jumbo mortgages", "Jumbo", "Questions about larger loan balances and property-specific requirements."],
];
const article = {title:"Conventional mortgages: down payment and comparing costs", category:"Purchase", description:"A starting point for comparing conventional loan options and preparing questions for a lender."};
export default function BlogPage() {
  const [searchQuery,setSearchQuery]=useState("");
  const query=searchQuery.trim().toLowerCase();
  const showArticle=[article.title,article.category,article.description].some(value=>value.toLowerCase().includes(query));
  const filtered=topics.filter(topic=>topic.some(value=>value.toLowerCase().includes(query)));
  return (
    <main className="relative min-h-screen bg-[#0a1628] text-[#f5f0e8] pt-12">
      <nav aria-label="Resource navigation" className="mx-auto flex max-w-5xl flex-wrap items-center gap-4 px-4 text-sm text-[#c9a84c]">
        <Link href="/">← RateHunter home</Link>
        <Link href="/programs">Loan programs</Link>
        <Link href="/#quote">Contact Ellis</Link>
      </nav>
      <section className="py-16 px-4 md:px-6 max-w-4xl mx-auto text-center">
        <h1 className="text-4xl md:text-6xl font-bold mb-4">Mortgage education hub</h1>
        <p className="text-lg text-[#8899aa] mb-8">Read our published guide and explore topics for future articles. Information is educational, not a loan offer or eligibility decision.</p>
        <div className="relative max-w-2xl mx-auto">
          <Search aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#8899aa]" />
          <Input aria-label="Search mortgage topics" value={searchQuery} onChange={event=>setSearchQuery(event.target.value)}
            placeholder="Search mortgage topics..." className="pl-12 bg-[#0f1f3d]/40 border-[#c9a84c]/20 text-[#f5f0e8] placeholder:text-[#8899aa]" />
        </div>
      </section>
      <section aria-label="Published guides and planned topics" className="px-4 md:px-6 pb-12 max-w-5xl mx-auto space-y-6">
        <p role="status" className="text-sm text-[#8899aa]">Showing {Number(showArticle)+filtered.length} of {topics.length+1} resources</p>
        {showArticle && <article className="rounded-xl border border-[#c9a84c]/30 bg-[#0f1f3d]/60 p-6">
          <p className="text-sm text-[#c9a84c] mb-2">Published guide · {article.category}</p>
          <h2 className="text-2xl font-bold mb-3">{article.title}</h2>
          <p className="text-[#8899aa] mb-4">{article.description}</p>
          <Link href="/blog/conventional-purchase-guide" className="inline-flex min-h-11 items-center gap-2 font-semibold text-[#c9a84c] underline underline-offset-4">
            Read conventional mortgage guide <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </article>}
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map(([title,category,description])=><article key={title} className="min-w-0 rounded-xl border border-[#c9a84c]/10 bg-[#0f1f3d]/40 p-5">
            <p className="text-xs text-[#8899aa] mb-2">{category} · Guide not yet published</p>
            <h2 className="text-xl font-semibold mb-2">{title}</h2>
            <p className="text-sm text-[#8899aa]">{description}</p>
          </article>)}
        </div>
        {!showArticle && filtered.length===0 && <p className="text-[#8899aa]">No matching topics. Try a different search.</p>}
      </section>
      <section className="px-4 py-16 max-w-4xl mx-auto text-center border-t border-[#c9a84c]/10">
        <h2 className="text-3xl font-bold mb-4">Have a mortgage question?</h2>
        <p className="text-[#8899aa] mb-6">Talk with Ellis about your goals, rather than relying on a generic estimate.</p>
        <Link href="/#quote" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#c9a84c] text-[#0a1628] px-8 py-3 font-semibold">Contact Ellis</Link>
      </section>
    </main>
  );
}
