import { KeyRound, Network, ShieldCheck, ServerCog } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const platformNotes = [
  {
    title: "Auth Direction",
    icon: KeyRound,
    status: "staged",
    detail:
      "Operator sign-in is prepared for the self-hosted Supabase Auth origin. Real account, owner authorization, network and CRM verification remain required.",
  },
  {
    title: "CRM Boundary",
    icon: ServerCog,
    status: "unqualified",
    detail:
      "Only a staged, owner-verified private CRM list boundary can be enabled after acceptance. Mutations and delivery remain disabled.",
  },
  {
    title: "Assistant Surface",
    icon: Network,
    status: "unqualified",
    detail:
      "OpenClaw and LiteLLM are intended internal tools. Assistant inference remains unavailable until the private route passes qualification.",
  },
  {
    title: "Compliance Guardrails",
    icon: ShieldCheck,
    status: "required",
    detail:
      "STOP, unsubscribe, reply-pausing, quiet hours, and quote generation must stay in services with tests.",
  },
];

const envGroups = [
  "CRM_API_URL / CRM_API_KEY",
  "QUOTE_API_URL / QUOTE_API_SECRET",
  "OPENCLAW_PUBLIC_BASE_URL / OPENCLAW_GATEWAY_TOKEN",
  "NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_NYRA_BROKER_SESSION_UI_ENABLED",
  "NYRA_BROKER_READS_ENABLED / NYRA_BROKER_OWNER_USER_ID",
  "NEXT_PUBLIC_LITELLM_URL / NEXT_PUBLIC_LITELLM_MCP_URL",
];

export default function SettingsPage() {
  return (
    <div className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-2 max-w-3xl text-muted-foreground">
          Platform notes for the consolidated broker webapp. This route records
          the auth, CRM, assistant, and deployment assumptions from the guidance
          folder until the live Oracle VPS services are wired end to end.
        </p>
      </div>

      <Card className="border-primary/25">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div><p className="font-semibold">Operator session</p><p className="text-sm text-muted-foreground">Sign in or sign out using the dedicated login route.</p></div>
          <Link href="/login" className="rounded-md border border-primary/45 px-4 py-2 text-sm font-medium hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring">Open login</Link>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {platformNotes.map(({ title, icon: Icon, status, detail }) => (
          <Card key={title} className="border-border/70 bg-card/80">
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <Icon className="size-5 text-primary" />
                {title}
              </CardTitle>
              <Badge variant="outline">{status}</Badge>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-6 text-muted-foreground">
                {detail}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="border-border/70 bg-card/80">
        <CardHeader>
          <CardTitle>Environment Contract</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {envGroups.map((env) => (
            <div
              key={env}
              className="min-w-0 rounded-lg border border-border/60 bg-background/40 px-4 py-3 font-mono text-xs [overflow-wrap:anywhere]"
            >
              {env}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
