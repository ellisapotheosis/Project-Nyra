import { campaigns } from "@/lib/mock-data";
import { demoRead, denyMutation } from "@/lib/server/broker-api-response";
export const dynamic = "force-dynamic";
export function GET() { return demoRead(() => ({ campaigns })); }
export async function POST(_request: Request) { return denyMutation(); }
