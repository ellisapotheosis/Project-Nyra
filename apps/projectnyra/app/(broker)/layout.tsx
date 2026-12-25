import type { ReactNode } from "react";
import { brokerDemoReadAccess } from "@/lib/server/broker-access-policy";
export const dynamic = "force-dynamic";

export default function BrokerLayout({ children }: { children: ReactNode }) {
  const demo = brokerDemoReadAccess().kind === "demo";
  return (
    <div className="space-y-4">
      <aside className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm leading-relaxed" aria-label="Broker data readiness">
        <p className="font-semibold">{demo ? "Isolated synthetic preview" : "Broker data integrations are not fully qualified"}</p>
        <p className="mt-1 text-muted-foreground">{demo
          ? "Illustrative records and arithmetic only. Do not enter real borrower information. Changes, approvals and external delivery are disabled."
          : "Live reads require a verified owner session and the explicitly qualified CRM list boundary. Other routes, approvals and delivery remain unavailable; any example values shown are not live records."}</p>
      </aside>
      {children}
    </div>
  );
}
