import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { googleContactsEnabled } from "@/server/google-contacts/flag";
import { googleContactsPublicStatus } from "@/server/google-contacts/credentials";
import { googleContactsSyncSummary } from "@/server/google-contacts/sync";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!googleContactsEnabled()) return apiError(404, "feature_disabled", "Función desactivada");
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo el propietario configura Google Contacts");
  }
  const [connection, counts] = await Promise.all([
    googleContactsPublicStatus(session.organizationId),
    googleContactsSyncSummary(session.organizationId),
  ]);
  return Response.json(
    { enabled: true, connection, counts },
    { headers: { "Cache-Control": "private, no-store" } }
  );
});
