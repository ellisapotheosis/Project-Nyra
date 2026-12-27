import { brokerDemoReadAccess } from "@/lib/server/broker-access-policy";
import { brokerJson, unavailable } from "@/lib/server/broker-api-response";

type QuoteScenario = {
  property_value: number;
  loan_amount: number;
  annual_interest_rate: number;
  term_years: number;
  credit_score: number;
};

function payment(principal: number, annualRate: number, years: number) {
  const monthlyRate = annualRate / 100 / 12;
  const months = years * 12;

  if (!monthlyRate) {
    return principal / months;
  }

  return (
    principal *
    ((monthlyRate * (1 + monthlyRate) ** months) /
      ((1 + monthlyRate) ** months - 1))
  );
}

function buildFallbackComparison(input: QuoteScenario) {
  const ltv = input.property_value
    ? (input.loan_amount / input.property_value) * 100
    : 0;
  const products = {
    conventional: { maxLtv: 97, rateAdjustment: 0, feeRate: 0.01 },
    fha: { maxLtv: 96.5, rateAdjustment: 0.125, feeRate: 0.0175 },
    va: { maxLtv: 100, rateAdjustment: -0.125, feeRate: 0.0215 },
    usda: { maxLtv: 100, rateAdjustment: 0.25, feeRate: 0.01 },
  };

  return Object.fromEntries(
    Object.entries(products).map(([type, product]) => {
      const available = ltv <= product.maxLtv;
      const annualRate = input.annual_interest_rate + product.rateAdjustment;
      const upfrontFees = Math.round(input.loan_amount * product.feeRate);
      const monthlyPayment = Math.round(
        payment(input.loan_amount + upfrontFees, annualRate, input.term_years)
      );

      return [
        type,
        available
          ? {
              available: true,
              quote_id: `mock-${type}-${Date.now()}`,
              monthly_payment: monthlyPayment,
              total_paid: monthlyPayment * input.term_years * 12,
              upfront_fees: upfrontFees,
              financed_amount: input.loan_amount + upfrontFees,
              summary: {
                assumptions: {
                  ltv: `${ltv.toFixed(1)}%`,
                  annual_rate: `${annualRate.toFixed(3)}%`,
                  credit_score: input.credit_score,
                },
              },
            }
          : {
              available: false,
              error: `LTV ${ltv.toFixed(1)}% exceeds ${product.maxLtv}% illustrative LTV assumption`,
            },
      ];
    })
  );
}

export async function POST(request: Request) {
  if (brokerDemoReadAccess().kind !== "demo") return unavailable();
  if (!request.headers.get("content-type")?.startsWith("application/json")) return unavailable(400);
  // Fixed small JSON body, no names or contact fields. Read at most 8 KiB.
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (!Number.isFinite(declared) || declared < 0 || declared > 8192 || !request.body) return unavailable(400);
  let raw = "";
  try {
    const reader = request.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 8192) { await reader.cancel(); return unavailable(400); }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
    } finally { reader.releaseLock(); }
    const input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input)) return unavailable(400);
    const keys = ["property_value", "loan_amount", "annual_interest_rate", "term_years", "credit_score"];
    if (Object.keys(input).length !== keys.length || !keys.every(key => Object.hasOwn(input, key) && typeof input[key] === "number" && Number.isFinite(input[key]))) return unavailable(400);
    const body = input as QuoteScenario;
    if (body.property_value <= 0 || body.property_value > 100_000_000 ||
        body.loan_amount <= 0 || body.loan_amount > 100_000_000 ||
        body.annual_interest_rate < 0.125 || body.annual_interest_rate > 25 ||
        !Number.isInteger(body.term_years) || body.term_years < 1 || body.term_years > 40 ||
        !Number.isInteger(body.credit_score) || body.credit_score < 300 || body.credit_score > 850) return unavailable(400);
    return brokerJson({
      comparison: buildFallbackComparison(body),
      property_value: body.property_value, loan_amount: body.loan_amount, credit_score: body.credit_score,
      source: "mock", disclaimer: "Illustrative arithmetic only; not an executable quote or eligibility determination.",
    });
  } catch { return unavailable(400); }
}
