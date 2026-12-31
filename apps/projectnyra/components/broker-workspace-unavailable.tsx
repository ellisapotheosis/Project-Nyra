import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function BrokerWorkspaceUnavailable({ title }: { title: string }) {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-start gap-4 p-6">
          <h2 className="text-xl font-semibold">Workspace data unavailable</h2>
          <p className="text-muted-foreground">
            This workspace does not yet have a qualified, owner-authenticated
            data connection. No application records or metrics are shown.
            The Lead Desk has a separate, explicitly authorized read path.
          </p>
          <Link href="/leads" className={cn(buttonVariants({}))}>
            Open Lead Desk
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
