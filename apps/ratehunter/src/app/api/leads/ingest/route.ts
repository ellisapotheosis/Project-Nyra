import { NextResponse } from "next/server";
import { z } from "zod";

// Never accept arbitrary borrower data or manufacture consent.
const leadInput = z.strictObject({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: z.email().max(254),
  phone: z.string().regex(/^[+0-9(). -]{7,30}$/).refine((value) => {
    const length = value.replace(/\D/g, "").length;
    return length >= 10 && length <= 15;
  }),
  source: z.literal("RATEHUNTER_LANDING"),
  consent: z.literal(true),
  consentTimestamp: z.iso.datetime(),
  loanPurpose: z.enum(["PURCHASE", "REFINANCE", "CASH_OUT"]).optional(),
  loanAmount: z.number().finite().nonnegative().optional(),
  propertyValue: z.number().finite().nonnegative().optional(),
  downPayment: z.number().finite().nonnegative().optional(),
  creditScore: z.enum(["EXCELLENT", "GOOD", "FAIR", "POOR"]).optional(),
  propertyType: z.enum(["SINGLE_FAMILY", "CONDO", "TOWNHOUSE", "MULTI_FAMILY"]).optional(),
  occupancy: z.enum(["PRIMARY", "SECONDARY", "INVESTMENT"]).optional(),
});
const unavailable = "Lead intake unavailable. Please contact Ellis directly.";
const reject = (status: number, error: string) =>
  NextResponse.json({ success: false, error }, { status });

function configuredDestination(): URL | null {
  try {
    const url = new URL(process.env.LEAD_CAPTURE_API_URL ?? "");
    if (url.protocol !== "https:" || url.pathname !== "/api/leads" ||
        url.username || url.password || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  // Keep this dormant until the operator has verified private/authenticated
  // ingress, consent persistence, CRM schema and end-to-end delivery.
  const destination = configuredDestination();
  const key = process.env.NYRA_LEAD_CAPTURE_API_KEY?.trim();
  if (process.env.NYRA_LEAD_INTAKE_ENABLED !== "true" || !destination || !key) {
    return reject(503, unavailable);
  }
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return reject(415, "JSON required.");
  }
  let data: unknown;
  try {
    // A reverse proxy must also enforce its inbound body limit.
    const body = await req.text();
    if (new TextEncoder().encode(body).byteLength > 16_384) {
      return reject(413, "Lead request too large.");
    }
    data = JSON.parse(body);
  } catch {
    return reject(400, "Invalid lead request.");
  }
  const validated = leadInput.safeParse(data);
  if (!validated.success) {
    return reject(400, "Valid contact details and explicit consent are required.");
  }

  try {
    const response = await fetch(destination.href, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key },
      body: JSON.stringify(validated.data),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return reject(502, unavailable);
    const result: unknown = await response.json();
    if (!result || typeof result !== "object" || !("success" in result) || result.success !== true) {
      return reject(502, unavailable);
    }
    // Do not return upstream IDs, diagnostics, borrower data, or a claim
    // that the request has already reached Twenty.
    return NextResponse.json({ success: true });
  } catch {
    return reject(502, unavailable);
  }
}
