import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { googleContactsEnabled } from "@/server/google-contacts/flag";
import { deleteGoogleContactsCredentials } from "@/server/google-contacts/credentials";

export const dynamic = "force-dynamic";

export const DELETE = withAuth(async (session) => {
  if (!googleContactsEnabled()) return apiError(404, "feature_disabled", "Función desactivada");
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo el propietario configura Google Contacts");
  }
  await deleteGoogleContactsCredentials(session.organizationId);
  return Response.json({ ok: true });
});
