import { NexusConsole } from "@/components/nexus-console";
import { PluginShell } from "@/components/plugin-shell";
import { getPluginConfig } from "@/lib/plugin-contract";

// The private standalone instance and existing Pages instance share source,
// but plugin mode is runtime-only and must be explicitly enabled.
export const dynamic = "force-dynamic";

export default function Page() {
  if (process.env.NYRA_NEXUS_PLUGIN_MODE === "1") {
    return <PluginShell parentOrigin={getPluginConfig(process.env)?.parentOrigin ?? null} />;
  }
  return <NexusConsole />;
}
