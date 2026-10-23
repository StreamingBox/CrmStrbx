import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { googleContactsEnabled } from "@/server/google-contacts/flag";
import { googleContactsPublicStatus } from "@/server/google-contacts/credentials";
import {
  enqueueGoogleContactsChanges,
  googleContactsSyncSummary,
  processGoogleContactsBatch,
} from "@/server/google-contacts/sync";

export const dynamic = "force-dynamic";

export const POST = withAuth(async (session) => {
  if (!googleContactsEnabled()) return apiError(404, "feature_disabled", "Función desactivada");
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo el propietario configura Google Contacts");
  }
  const connection = await googleContactsPublicStatus(session.organizationId);
  if (!connection || connection.status !== "connected") {
    return apiError(409, "google_not_connected", "Conecta o reconecta primero la cuenta Google");
  }
  const queued = await enqueueGoogleContactsChanges(session.organizationId, { force: true });
  void processGoogleContactsBatch(session.organizationId).catch(() => {
    console.error("[google-contacts] no se pudo iniciar la tanda manual");
  });
  const counts = await googleContactsSyncSummary(session.organizationId);
  return Response.json({ queued, counts }, { status: 202, headers: { "Cache-Control": "no-store" } });
});
