import { NextResponse } from "next/server";
import { checkReadiness } from "@/lib/litellm-readiness";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = await checkReadiness(process.env.NYRA_LITELLM_STATUS_ORIGIN);
  return NextResponse.json(
    { checkedAt: new Date().toISOString(), probes: [{ id: "litellm", status }] },
    { headers: { "Cache-Control": "no-store" } }
  );
}
