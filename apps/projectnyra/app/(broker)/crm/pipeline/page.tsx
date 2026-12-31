"use client";

import { useState } from "react";
import Link from "next/link";
import { crmApi } from "@/lib/api/crm";
import { summarizeVerifiedPipeline, type PipelineSummary } from "@/lib/broker-pipeline";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type View = { kind: "idle" | "loading" | "unavailable" } | { kind: "verified"; summary: PipelineSummary };

export default function PipelinePage() {
  const [view, setView] = useState<View>({ kind: "idle" });

  async function load() {
    if (view.kind === "loading") return;
    setView({ kind: "loading" });
    try {
      // The existing same-origin client attaches an in-memory bearer only
      // to GET /api/leads; the server independently validates owner access.
      const summary = summarizeVerifiedPipeline(await crmApi.getLeads());
      setView(summary ? { kind: "verified", summary } : { kind: "unavailable" });
    } catch {
      setView({ kind: "unavailable" });
    }
  }

  return (
    <section className="space-y-6" aria-labelledby="pipeline-title">
      <div className="space-y-3">
        <h1 id="pipeline-title" className="text-3xl font-semibold tracking-tight">CRM pipeline</h1>
        <p className="max-w-3xl text-muted-foreground">Read-only status counts from the qualified Twenty lead-list adapter. Edit records in Twenty itself. This view does not claim loan volume, conversion, application progress, or live activity.</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={() => void load()} disabled={view.kind === "loading"}>
            {view.kind === "loading" ? "Checking access…" : view.kind === "verified" ? "Refresh status counts" : "Load verified status counts"}
          </Button>
          <Link href="/login" className="rounded-lg border px-3 py-2 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">Operator login</Link>
        </div>
      </div>
      <div role="status" aria-live="polite">
        {view.kind === "idle" && <p className="text-sm text-muted-foreground">No CRM records loaded. Use the button to request owner-verified access.</p>}
        {view.kind === "loading" && <p className="text-sm text-muted-foreground">Checking the private CRM read boundary.</p>}
        {view.kind === "unavailable" && <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-muted-foreground">Verified CRM status is unavailable. Confirm your operator session and the private CRM adapter; example data is not displayed as live.</p>}
        {view.kind === "verified" && <div className="space-y-4">
          <p className="text-sm font-medium text-primary">Source: verified CRM lead-list response (read-only)</p>
          <Card>
            <CardHeader><CardTitle>Reported leads</CardTitle></CardHeader>
            <CardContent className="text-3xl font-semibold">{view.summary.total}</CardContent>
          </Card>
          {view.summary.statuses.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Reported status counts">
            {view.summary.statuses.map(({ label, count }) => <Card key={label}><CardHeader><CardTitle className="break-words text-base">{label}</CardTitle></CardHeader><CardContent className="text-2xl font-semibold">{count}</CardContent></Card>)}
          </div> : <p className="text-sm text-muted-foreground">No leads returned by the verified adapter.</p>}
        </div>}
      </div>
    </section>
  );
}
