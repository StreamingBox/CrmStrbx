import { redirect } from "next/navigation";
import { RemindersCalendar } from "@/components/sales/reminders-calendar";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { bogotaDateOnly } from "@/server/sales-reminders/dates";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";

export const dynamic = "force-dynamic";

export default async function RemindersPage() {
  const session = await getSessionOrNull();
  if (!session || !canConfigure(session.role) || !streamingBoxSalesEnabled()) {
    redirect("/inbox");
  }

  return <RemindersCalendar initialDate={bogotaDateOnly(new Date())} />;
}
