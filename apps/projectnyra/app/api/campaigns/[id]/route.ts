import { campaigns } from "@/lib/mock-data";
import { brokerDemoReadAccess } from "@/lib/server/broker-access-policy";
import { brokerJson, unavailable, denyMutation } from "@/lib/server/broker-api-response";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (brokerDemoReadAccess().kind !== "demo") return unavailable();
  const { id } = await params;
  const campaign = campaigns.find(entry => entry.id === id);
  return campaign ? brokerJson({ ...campaign, loanPurpose: "PURCHASE", active: campaign.status === "Running", steps: [], source: "mock" }) : unavailable(404);
}
export async function PUT(_request: Request) { return denyMutation(); }
export async function DELETE(_request: Request) { return denyMutation(); }
