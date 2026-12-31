import { redirect } from "next/navigation";

// Preserve bookmarks; the authoritative pipeline location is within CRM.
export default function PipelinePage() {
  redirect("/crm/pipeline");
}
