export type Readiness = "healthy" | "degraded" | "offline" | "unknown";

export async function checkReadiness(value: string | undefined, request = fetch): Promise<Readiness> {
  if (!value) return "unknown";
  try {
    const origin = new URL(value);
    if (
      !["https:", "http:"].includes(origin.protocol) ||
      origin.username || origin.password || origin.pathname !== "/" ||
      origin.search || origin.hash
    ) return "unknown";
    const response = await request(new URL("/health/readiness", origin), {
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(1800),
    });
    const status = response.status;
    if (status >= 500) return "degraded";
    if (!response.ok || !response.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return "unknown";
    }
    if (!response.body) return "unknown";
    const reader = response.body.getReader();
    let body = "";
    let bytes = 0;
    const decoder = new TextDecoder("utf-8", { fatal: true });
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > 16_384) {
          await reader.cancel();
          return "unknown";
        }
        body += decoder.decode(chunk.value, { stream: true });
      }
      body += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    const payload: unknown = JSON.parse(body);
    if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
        !("status" in payload)) return "unknown";
    if (payload.status !== "healthy") return "unknown";
    // A fail-open DB policy can return 200 while the database is unavailable.
    if ("db" in payload && payload.db === "disconnected") return "degraded";
    return "healthy";
  } catch {
    return "unknown";
  }
}
