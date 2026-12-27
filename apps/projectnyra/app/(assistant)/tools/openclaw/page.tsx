import Link from "next/link";
import { Bot, CircleSlash, LockKeyhole, Network, ShieldCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const checks = [
  { icon: LockKeyhole, title: "Operator session", description: "A verified broker session must authorize every assistant request." },
  { icon: Network, title: "Local-only routing", description: "The selected worker model must be reachable without a cloud fallback." },
  { icon: ShieldCheck, title: "Acceptance tests", description: "Synthetic tool calls, offline-worker behavior and data isolation must pass." },
];

export default function OpenClawToolsPage() {
  return (
    <section className="mx-auto max-w-4xl space-y-6" aria-labelledby="openclaw-title">
      <div className="flex items-start gap-4">
        <span className="rounded-2xl border border-primary/20 bg-primary/10 p-3 text-primary"><Bot aria-hidden="true" className="size-7" /></span>
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Operator tools</p>
          <h1 id="openclaw-title" className="mt-1 text-3xl font-bold tracking-tight">OpenClaw readiness</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">The gateway integration is staged. This panel never sends chat messages or probes an unverified upstream.</p>
        </div>
      </div>
      <Card className="border-primary/25">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><CircleSlash aria-hidden="true" className="size-5 text-muted-foreground" /> Private inference not verified</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <p className="text-sm text-muted-foreground">Inference stays unavailable rather than routing borrower information to an unapproved or billable provider.</p>
          <ol className="grid gap-3 sm:grid-cols-3">
            {checks.map(({ icon: Icon, title, description }) => (
              <li key={title} className="rounded-xl border bg-muted/20 p-4">
                <Icon aria-hidden="true" className="mb-3 size-5 text-primary" />
                <h2 className="text-sm font-semibold">{title}</h2>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{description}</p>
              </li>
            ))}
          </ol>
          <Link className={buttonVariants({ variant: "outline" })} href="/assistant">Back to assistant workspace</Link>
        </CardContent>
      </Card>
    </section>
  );
}
