import { leads } from "@/lib/mock-data";
import { brokerDemoReadAccess } from "@/lib/server/broker-access-policy";
import { brokerJson, unavailable } from "@/lib/server/broker-api-response";

export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (brokerDemoReadAccess().kind !== "demo") return unavailable();
  const { id } = await params;
  return leads.some(entry => entry.id === id) ? brokerJson({ logs: [], source: "mock" }) : unavailable(404);
}
