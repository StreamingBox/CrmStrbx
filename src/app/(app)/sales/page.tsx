import { redirect } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";
import { StreamingBoxSalesClient } from "@/components/sales/streaming-box-sales-client";

export const dynamic = "force-dynamic";

export default async function SalesPage() {
  const session = await getSessionOrNull();
  if (!session || !canConfigure(session.role) || !streamingBoxSalesEnabled()) {
    redirect("/inbox");
  }

  return <StreamingBoxSalesClient />;
}
