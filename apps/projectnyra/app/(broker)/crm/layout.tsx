import type { ReactNode } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { TWENTY_URL } from "@/lib/broker-navigation";

export default function CrmLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-6">
      <nav aria-label="Mortgage CRM navigation" className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card/80 p-3">
        <Link className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" href="/crm">CRM overview</Link>
        <Link className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" href="/crm/pipeline">Pipeline</Link>
        <Link className="inline-flex items-center gap-2 rounded-lg border border-primary/35 px-3 py-2 text-sm font-medium text-primary hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring"
          href={TWENTY_URL} target="_blank" rel="noopener noreferrer">Open Twenty CRM <ExternalLink aria-hidden="true" className="size-4" /></Link>
      </nav>
      {children}
    </div>
  );
}
