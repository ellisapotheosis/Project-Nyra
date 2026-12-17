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
    return "healthy";
  } catch {
    return "unknown";
  }
}
