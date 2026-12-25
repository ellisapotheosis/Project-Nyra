import Link from "next/link";
import { ArrowRight, Bot, Calculator, ClipboardList, LockKeyhole, Workflow } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const workspaces = [
  { title: "Lead workspace", href: "/leads", icon: ClipboardList, description: "Review the lead queue and available borrower context in the designated broker workspace." },
  { title: "Quote workspace", href: "/quotes", icon: Calculator, description: "Review deterministic mortgage quote tools without an assistant-generated recommendation." },
  { title: "Campaign workspace", href: "/campaigns", icon: Workflow, description: "Navigate campaign setup and review existing sequences without delegating communication to an agent." },
];

export default function AssistantPage() {
  return (
    <section className="mx-auto max-w-5xl space-y-6" aria-labelledby="assistant-title">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <span className="rounded-2xl border border-primary/20 bg-primary/10 p-3 text-primary"><Bot aria-hidden="true" className="size-7" /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Broker workspace</p>
            <h1 id="assistant-title" className="mt-1 text-3xl font-bold tracking-tight">Nyra assistant</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">One place to navigate your mortgage workflows, with private intelligence reserved for the verified local gateway.</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground"><LockKeyhole aria-hidden="true" className="size-3.5" /> Inference unavailable</span>
      </header>
      <Card className="overflow-hidden border-primary/25">
        <CardHeader className="border-b bg-muted/20">
          <CardTitle className="text-xl">Private inference not verified</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 pt-6">
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">The assistant does not accept borrower messages until broker authentication and a strictly local, no-cost route pass verification. No model is reported as connected and no inference request is sent.</p>
          <Link href="/tools/openclaw" className={buttonVariants({ variant: "outline" })}>Review gateway readiness <ArrowRight aria-hidden="true" className="ml-1 size-4" /></Link>
        </CardContent>
      </Card>
      <div className="grid gap-4 md:grid-cols-3">
        {workspaces.map(({ title, href, icon: Icon, description }) => (
          <Card key={href} className="flex flex-col">
            <CardHeader>
              <Icon aria-hidden="true" className="mb-2 size-5 text-primary" />
              <CardTitle className="text-base">{title}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col items-start gap-4">
              <p className="flex-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
              <Link href={href} className={buttonVariants({ variant: "ghost" })}>Open workspace <ArrowRight aria-hidden="true" className="ml-1 size-4" /><span className="sr-only">: {title}</span></Link>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
