export type PipelineSummary = {
  total: number;
  statuses: { label: string; count: number }[];
};

// Only the owner-verified CRM lead-list boundary is a live source. Do not
// infer pipeline dollars, conversion, stages, or activity from missing fields.
export function summarizeVerifiedPipeline(payload: unknown): PipelineSummary | null {
  if (!payload || typeof payload !== "object" || !("source" in payload)
      || payload.source !== "crm" || !("leads" in payload) || !Array.isArray(payload.leads)
      || payload.leads.length > 1000) return null;
  const statuses = new Map<string, number>();
  const ids = new Set<string>();
  for (const item of payload.leads) {
    if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id
        || item.id.length > 128 || ids.has(item.id)) return null;
    ids.add(item.id);
    const status = typeof item.status === "string" && item.status.trim() && item.status.length <= 256
      ? item.status.trim() : "Not reported";
    statuses.set(status, (statuses.get(status) ?? 0) + 1);
  }
  return {
    total: ids.size,
    statuses: [...statuses].map(([label,count]) => ({label,count}))
      .sort((a,b) => b.count-a.count || a.label.localeCompare(b.label)),
  };
}
