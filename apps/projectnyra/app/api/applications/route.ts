import { applications } from "@/lib/mock-data";
import { demoRead } from "@/lib/server/broker-api-response";
export const dynamic = "force-dynamic";
export function GET() { return demoRead(() => ({ applications })); }
