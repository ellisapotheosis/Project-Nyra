import { NextResponse } from "next/server";
import { checkReadiness } from "@/lib/litellm-readiness";
import { readAuthorizedReadiness } from "@/lib/access-readiness";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const status = process.env.NYRA_NEXUS_PLUGIN_MODE === "1" ? "unknown" : await readAuthorizedReadiness(request, {
    origin: process.env.NYRA_LITELLM_STATUS_ORIGIN,
    issuer: process.env.NYRA_CF_ACCESS_TEAM_DOMAIN,
    audience: process.env.NYRA_CF_ACCESS_AUDIENCE,
  }, checkReadiness);
  return NextResponse.json(
    { checkedAt: new Date().toISOString(), probes: [{ id: "litellm", status }] },
    { headers: { "Cache-Control": "no-store" } }
  );
}
