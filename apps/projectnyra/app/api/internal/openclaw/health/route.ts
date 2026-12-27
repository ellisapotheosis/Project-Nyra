import { NextResponse } from "next/server";

// This is a feature-readiness response, not an upstream network health probe.
export async function GET() {
  return NextResponse.json(
    { ok: false, status: "not_verified", code: "PRIVATE_ASSISTANT_UNAVAILABLE" },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
