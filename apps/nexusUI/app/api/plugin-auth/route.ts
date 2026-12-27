import { authorizePluginRequest, getPluginConfig } from "@/lib/plugin-contract";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return authorizePluginRequest(request, getPluginConfig(process.env));
}
