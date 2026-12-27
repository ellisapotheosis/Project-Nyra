import { getPluginConfig, pluginManifest } from "@/lib/plugin-contract";

export const dynamic = "force-dynamic";

export function GET() {
  const enabled = Boolean(getPluginConfig(process.env));
  return Response.json(enabled ? pluginManifest : { error:"Not found" }, {
    status: enabled ? 200 : 404,
    headers: { "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff" },
  });
}
