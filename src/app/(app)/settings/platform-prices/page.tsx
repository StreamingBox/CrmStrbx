import { PlatformPricesClient } from "@/components/settings/platform-prices-client";
import { requireSession } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
export const dynamic = "force-dynamic";
export default async function PlatformPricesPage() {
  const session = await requireSession();
  return <PlatformPricesClient canEdit={canConfigure(session.role)} />;
}
