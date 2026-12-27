"use client";

import { useEffect, useState } from "react";
import { NexusConsole } from "@/components/nexus-console";
import { isPluginMessage } from "@/lib/plugin-contract";

export function PluginShell({ parentOrigin }: { parentOrigin: string | null }) {
  const [state, setState] = useState<"waiting" | "authorized" | "denied">("waiting");

  useEffect(() => {
    if (!parentOrigin || window.parent === window) return;
    let active = true;
    let pending = false;
    const abort = new AbortController();
    const handle = async (event: MessageEvent) => {
      if (pending || !isPluginMessage(event, parentOrigin, window.parent)) return;
      pending = true;
      try {
        const result = await fetch("/api/plugin-auth", {
          method:"POST", headers:{"Content-Type":"application/json"},
          body:JSON.stringify({session_claim:event.data.session_claim}),
          credentials:"omit", cache:"no-store", redirect:"error", signal:abort.signal,
        });
        const data = await result.json();
        if (active) setState(result.ok && data.authenticated === true ? "authorized" : "denied");
      } catch { if (active) setState("denied"); }
      finally { pending = false; }
    };
    window.addEventListener("message", handle);
    return () => {
      active = false;
      abort.abort();
      window.removeEventListener("message", handle);
    };
  }, [parentOrigin]);

  if (state === "authorized") return <NexusConsole plugin />;
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <section className="w-full max-w-lg space-y-4 rounded-xl border border-cyan-400/30 bg-card p-8">
        <p className="text-sm uppercase tracking-widest text-cyan-200">Project Nyra • Nexus</p>
        <h1 className="text-2xl font-semibold">LiteLLM plugin sign-in</h1>
        <p role="status" className="text-sm text-muted-foreground">
          {!parentOrigin ? "Plugin configuration is incomplete." : state === "denied" ?
            "Owner verification failed. Select Nyra Nexus again from the authenticated LiteLLM dashboard." :
            "Waiting for the authenticated LiteLLM owner. Open Nyra Nexus from the dashboard workspace selector."}
        </p>
        <p className="text-xs text-muted-foreground">No credentials are entered here. Live administrative actions remain in the AI Gateway.</p>
      </section>
    </main>
  );
}
