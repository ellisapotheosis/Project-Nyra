import { leads } from "@/lib/mock-data";
import { brokerDemoReadAccess } from "@/lib/server/broker-access-policy";
import { brokerJson, unavailable } from "@/lib/server/broker-api-response";

export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (brokerDemoReadAccess().kind !== "demo") return unavailable();
  const { id } = await params;
  const lead = leads.find(entry => entry.id === id);
  return lead ? brokerJson({ lead, source: "mock" }) : unavailable(404);
}
