import { applications, leads } from "@/lib/mock-data";
import { demoRead } from "@/lib/server/broker-api-response";
export const dynamic = "force-dynamic";
export function GET() {
  return demoRead(() => {
    const grouped = new Map<string, number>();
    for (const lead of leads) {
      const key = lead.campaignStatus || lead.stage || "Unassigned";
      grouped.set(key, (grouped.get(key) ?? 0) + 1);
    }
    return { pipeline: Array.from(grouped.entries()).map(([status, total]) => ({
      campaign_name: "Sample mortgage workspace", status, total, next_touch: applications[0]?.updatedAt ?? null,
    })) };
  });
}
