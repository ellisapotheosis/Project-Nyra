"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Home,
  TrendingUp,
  Building2,
  DollarSign,
  Clock,
  Users,
  Search,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

// Educational topic taxonomy; not a lender availability catalog.
const loanPrograms = [
  // Residential Purchase (12)
  { id: 1, name: "Conventional Purchase", category: "Residential Purchase", icon: Home, description: "Compare conventional purchase options" },
  { id: 2, name: "FHA Purchase", category: "Residential Purchase", icon: Home, description: "Discuss FHA-insured purchase options" },
  { id: 3, name: "VA Purchase", category: "Residential Purchase", icon: Home, description: "Discuss VA eligibility and purchase options" },
  { id: 4, name: "USDA Purchase", category: "Residential Purchase", icon: Home, description: "Discuss USDA eligibility and property location" },
  { id: 5, name: "Jumbo Purchase", category: "Residential Purchase", icon: Home, description: "Discuss applicable loan limits and larger balances" },
  { id: 6, name: "FHA, VA and USDA comparison", category: "Residential Purchase", icon: Home, description: "Compare government-backed options separately" },
  { id: 7, name: "Bank Statement Qualifying", category: "Residential Purchase", icon: Home, description: "Self-employed income verification" },
  { id: 8, name: "Asset Depletion", category: "Residential Purchase", icon: Home, description: "Discuss asset and income documentation" },
  { id: 9, name: "Portfolio Loans", category: "Residential Purchase", icon: Home, description: "Bank-held, flexible guidelines" },
  { id: 10, name: "Construction-to-Perm", category: "Residential Purchase", icon: Home, description: "New build with conversion" },
  { id: 11, name: "New Construction", category: "Residential Purchase", icon: Home, description: "Builder programs" },
  { id: 12, name: "Foreign National", category: "Residential Purchase", icon: Home, description: "Discuss documentation for international buyers" },

  // Refinance (15)
  { id: 13, name: "Rate & Term Refi", category: "Refinance", icon: TrendingUp, description: "Compare rate and term changes" },
  { id: 14, name: "Cash-Out Refinance", category: "Refinance", icon: DollarSign, description: "Extract equity for expenses" },
  { id: 15, name: "FHA Streamline", category: "Refinance", icon: TrendingUp, description: "Discuss FHA refinance requirements" },
  { id: 16, name: "VA Streamline (IRRRL)", category: "Refinance", icon: TrendingUp, description: "Discuss VA refinance requirements" },
  { id: 17, name: "ARM to Fixed", category: "Refinance", icon: TrendingUp, description: "Adjustable to fixed rate" },
  { id: 18, name: "No-Cash-Out Refinance", category: "Refinance", icon: TrendingUp, description: "Compare refinance costs without cash out" },
  { id: 19, name: "Investment Property Refi", category: "Refinance", icon: Building2, description: "Rental/investment cash-out" },
  { id: 20, name: "Reverse Mortgage", category: "Refinance", icon: TrendingUp, description: "Discuss age, eligibility and home equity" },
  { id: 21, name: "HELOC (Home Equity Line)", category: "Refinance", icon: DollarSign, description: "Flexible credit line on equity" },
  { id: 22, name: "HELOAN (Home Equity Loan)", category: "Refinance", icon: DollarSign, description: "Fixed second mortgage" },
  { id: 23, name: "FHA 203(k) Rehab", category: "Refinance", icon: Building2, description: "Fixer-upper purchase + rehab" },
  { id: 24, name: "Irrevocable Trust Refi", category: "Refinance", icon: TrendingUp, description: "Trust-held property financing" },
  { id: 25, name: "Bridge Loan", category: "Refinance", icon: Clock, description: "Short-term for gap financing" },
  { id: 26, name: "Interest Rate Reduction", category: "Refinance", icon: TrendingUp, description: "FHA/VA rate reduction only" },
  { id: 27, name: "Debt Consolidation Refi", category: "Refinance", icon: DollarSign, description: "Roll CC/loans into mortgage" },

  // Alternative/Non-QM (16)
  { id: 28, name: "Non-QM (Bank Statement)", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss self-employed income documentation" },
  { id: 29, name: "Non-QM (Asset-Based)", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss qualifying asset documentation" },
  { id: 30, name: "Non-QM (1099 Income)", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss contractor and freelance income" },
  { id: 31, name: "Non-QM (Stated Income)", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss permitted income documentation options" },
  { id: 32, name: "Non-QM (Credit Impaired)", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss credit history and underwriting" },
  { id: 33, name: "Non-QM (Gig Economy)", category: "Alternative/Non-QM", icon: DollarSign, description: "Uber/Lyft/DoorDash income" },
  { id: 34, name: "Crypto/Digital Asset", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss documentation and asset treatment" },
  { id: 35, name: "Foreign Income", category: "Alternative/Non-QM", icon: DollarSign, description: "International/expat income" },
  { id: 36, name: "Recently Divorced", category: "Alternative/Non-QM", icon: Users, description: "Alimony/child support income" },
  { id: 37, name: "Bankruptcy (Chapter 7)", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss timing and eligibility after discharge" },
  { id: 38, name: "Bankruptcy (Chapter 13)", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss plan status and eligibility" },
  { id: 39, name: "Foreclosure Recovery", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss timing and eligibility after foreclosure" },
  { id: 40, name: "Short Sale", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss timing and eligibility after a short sale" },
  { id: 41, name: "Late Payments/Charge-Off", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss recent credit events" },
  { id: 42, name: "Medical/Hardship Collections", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss medical collections and credit review" },
  { id: 43, name: "Limited Credit History", category: "Alternative/Non-QM", icon: DollarSign, description: "Discuss limited credit history" },

  // Commercial/Investment (12)
  { id: 44, name: "Commercial Real Estate", category: "Commercial/Investment", icon: Building2, description: "Multi-family, office, retail" },
  { id: 45, name: "Investment Property", category: "Commercial/Investment", icon: Building2, description: "Rental homes, duplexes" },
  { id: 46, name: "Fix & Flip", category: "Commercial/Investment", icon: Building2, description: "Discuss renovation financing and timelines" },
  { id: 47, name: "Business Purpose Loan", category: "Commercial/Investment", icon: Building2, description: "Owner-occupied commercial" },
  { id: 48, name: "Portfolio Loan (Investment)", category: "Commercial/Investment", icon: Building2, description: "Flexible investment terms" },
  { id: 49, name: "DSCR (Debt Service Coverage)", category: "Commercial/Investment", icon: Building2, description: "Discuss rental cash flow and underwriting" },
  { id: 50, name: "Stated Income Investment", category: "Commercial/Investment", icon: Building2, description: "Discuss permitted income documentation options" },
  { id: 51, name: "Bridge Loan (Commercial)", category: "Commercial/Investment", icon: Clock, description: "Gap funding for trades" },
  { id: 52, name: "Hard Money Loan", category: "Commercial/Investment", icon: DollarSign, description: "Asset-based, short-term" },
  { id: 53, name: "Mezz Financing", category: "Commercial/Investment", icon: Building2, description: "Subordinate financing" },
  { id: 54, name: "Line of Credit (LOC)", category: "Commercial/Investment", icon: DollarSign, description: "Flexible revolving credit" },
  { id: 55, name: "SBA Loans", category: "Commercial/Investment", icon: Building2, description: "Small Business Administration" },

  // Special Programs (10)
  { id: 56, name: "ARM (5/1, 7/1, 10/1)", category: "Special Programs", icon: TrendingUp, description: "Adjustable rate mortgages" },
  { id: 57, name: "Interest-Only ARM", category: "Special Programs", icon: TrendingUp, description: "Pay interest only first years" },
  { id: 58, name: "Balloon Loan", category: "Special Programs", icon: Home, description: "Large payment due at maturity" },
  { id: 59, name: "Personal Loan", category: "Special Programs", icon: DollarSign, description: "Unsecured credit" },
  { id: 60, name: "Hard Money (Residential)", category: "Special Programs", icon: DollarSign, description: "Discuss costs and timing of asset-based financing" },
  { id: 61, name: "Private Money/Portfolio", category: "Special Programs", icon: DollarSign, description: "Private investor backed" },
  { id: 62, name: "Energy-Efficient Mortgage", category: "Special Programs", icon: Home, description: "Solar/efficiency upgrades" },
  { id: 63, name: "Family Loan Formalization", category: "Special Programs", icon: Users, description: "Formalize informal loans" },
  { id: 64, name: "Lease-to-Own", category: "Special Programs", icon: Home, description: "Rent-to-own transition financing" },
  { id: 65, name: "Co-Signer/Co-Borrower", category: "Special Programs", icon: Users, description: "Secondary borrower qualification" },

  // Jumbo/High-Balance (6)
  { id: 66, name: "Large-balance jumbo", category: "Jumbo/High-Balance", icon: DollarSign, description: "Luxury home financing" },
  { id: 67, name: "Jumbo Portfolio", category: "Jumbo/High-Balance", icon: DollarSign, description: "Flexible jumbo terms" },
  { id: 68, name: "Jumbo ARM", category: "Jumbo/High-Balance", icon: TrendingUp, description: "Adjustable jumbo rate" },
  { id: 69, name: "Super jumbo", category: "Jumbo/High-Balance", icon: DollarSign, description: "Discuss larger financing needs" },
  { id: 70, name: "Investment Jumbo", category: "Jumbo/High-Balance", icon: Building2, description: "High-balance investment prop" },
  { id: 71, name: "Jumbo Refi", category: "Jumbo/High-Balance", icon: TrendingUp, description: "Refinance large balances" },

  // Niche/Specialty (2)
  { id: 72, name: "Construction Loan", category: "Niche/Specialty", icon: Building2, description: "New build progress-based" },
  { id: 73, name: "Manufactured/Mobile Home", category: "Niche/Specialty", icon: Home, description: "Mobile home financing" },
];

const categories = [
  "All",
  "Residential Purchase",
  "Refinance",
  "Alternative/Non-QM",
  "Commercial/Investment",
  "Special Programs",
  "Jumbo/High-Balance",
  "Niche/Specialty",
];

export default function ProgramsPage() {
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");

  const filtered = loanPrograms.filter((prog) => {
    const categoryMatch =
      selectedCategory === "All" || prog.category === selectedCategory;
    const searchMatch =
      prog.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      prog.description.toLowerCase().includes(searchQuery.toLowerCase());
    return categoryMatch && searchMatch;
  });

  return (
    <main className="relative min-h-screen bg-[#0a1628] text-[#f5f0e8] pt-12">
      <nav aria-label="Resource navigation" className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 text-sm text-[#c9a84c]">
        <Link href="/">← RateHunter home</Link>
        <Link href="/blog">Mortgage education</Link>
        <Link href="/#quote">Contact Ellis</Link>
      </nav>
      <section className="py-16 px-4 md:px-6 lg:px-8 max-w-7xl mx-auto">
        <h1 className="text-4xl md:text-6xl font-bold mb-4 text-center">Loan programs to explore</h1>
        <p className="text-lg text-[#8899aa] text-center mb-8 max-w-2xl mx-auto">
          Explore financing topics and bring your questions to a first conversation. This is an educational directory, not a list of currently offered or guaranteed loan products. Availability and eligibility need individual review.
        </p>
        <div className="space-y-6">
          <div className="relative">
            <Search aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#8899aa]" />
            <Input type="text" aria-label="Search loan topics" placeholder="Search loan topics..."
              value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-12 bg-[#0f1f3d]/40 border-[#c9a84c]/20 text-[#f5f0e8] placeholder:text-[#8899aa]" />
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Loan topic categories">
            {categories.map((cat) => (
              <button key={cat} type="button" aria-pressed={selectedCategory === cat}
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-11 px-4 py-2 rounded-lg border transition-colors ${
                  selectedCategory === cat
                    ? "bg-[#c9a84c] border-[#c9a84c] text-[#0a1628]"
                    : "border-[#c9a84c]/30 text-[#8899aa] hover:border-[#c9a84c]/50 hover:text-[#c9a84c]"
                }`}>{cat}</button>
            ))}
          </div>
          <noscript><p className="text-sm text-[#8899aa]">All topics are shown. Enable JavaScript to filter the directory.</p></noscript>
          <p role="status" className="text-sm text-[#8899aa]">Showing {filtered.length} of {loanPrograms.length} topics</p>
        </div>
      </section>
      <section aria-label="Financing topics" className="pb-12 px-4 md:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((prog) => (
            <article key={prog.id} className="h-full min-w-0 p-5 rounded-xl border border-[#c9a84c]/10 bg-[#0f1f3d]/40">
              <div className="mb-4 flex items-center gap-3">
                <div className="shrink-0 p-2 bg-[#c9a84c]/10 rounded-lg">
                  <prog.icon aria-hidden="true" className="w-6 h-6 text-[#c9a84c]" />
                </div>
                <h2 className="min-w-0 font-semibold text-[#f5f0e8]">{prog.name}</h2>
              </div>
              <p className="text-sm text-[#8899aa] mb-4">{prog.description}</p>
              <div className="pt-4 border-t border-[#c9a84c]/10">
                <Badge variant="outline" className="text-xs border-[#c9a84c]/20 text-[#8899aa]">{prog.category}</Badge>
              </div>
            </article>
          ))}
        </div>
        {filtered.length === 0 && (
          <div className="text-center py-12">
            <p className="text-[#8899aa] mb-4">No matching loan topics</p>
            <Button onClick={() => { setSearchQuery(""); setSelectedCategory("All"); }}
              variant="outline" className="border-[#c9a84c]/30 text-[#c9a84c]">
              <X aria-hidden="true" className="w-4 h-4 mr-2" /> Clear filters
            </Button>
          </div>
        )}
      </section>
      <section className="py-16 px-4 md:px-6 max-w-4xl mx-auto text-center border-t border-[#c9a84c]/10">
        <h2 className="text-3xl font-bold mb-4">Not sure which program fits?</h2>
        <p className="text-lg text-[#8899aa] mb-6">Contact Ellis to discuss your situation and compare available loan programs.</p>
        <Link href="/#quote" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#c9a84c] text-[#0a1628] hover:bg-[#f0d080] px-8 py-3 font-semibold">Contact Ellis</Link>
      </section>
    </main>
  );
}
