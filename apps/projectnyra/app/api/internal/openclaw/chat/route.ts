import { NextResponse } from "next/server";

// The broker session and private, strictly zero-cost model route are not yet
// qualified end to end. Refuse before reading any borrower conversation.
export async function POST(_request: Request) {
  return NextResponse.json(
    { error: "Private assistant inference is not verified.", code: "PRIVATE_ASSISTANT_UNAVAILABLE" },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
