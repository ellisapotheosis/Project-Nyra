import { leads } from "@/lib/mock-data";
import { brokerReadAccess, fetchPrivateCrmRead } from "@/lib/server/broker-access-policy";
import { brokerJson, unavailable } from "@/lib/server/broker-api-response";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const access = await brokerReadAccess(request);
  if (access.kind === "denied") return unavailable(access.status);
  if (access.kind === "demo") return brokerJson({ leads, source: "mock" });
  const result = await fetchPrivateCrmRead(access, "/api/leads");
  return result.ok ? brokerJson({ ...result.data, source: "crm" }) : unavailable(result.status);
}
