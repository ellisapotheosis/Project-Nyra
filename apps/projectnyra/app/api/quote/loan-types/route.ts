import { demoRead } from "@/lib/server/broker-api-response";
export const dynamic = "force-dynamic";
const illustrativeLoanTypes = [
  { type: "conventional", name: "Conventional", max_ltv: 97 },
  { type: "fha", name: "FHA", max_ltv: 96.5 },
  { type: "va", name: "VA", max_ltv: 100 },
  { type: "usda", name: "USDA", max_ltv: 100 },
];
export function GET() { return demoRead(() => ({ loan_types: illustrativeLoanTypes })); }
