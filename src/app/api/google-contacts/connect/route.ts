import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { googleContactsEnabled } from "@/server/google-contacts/flag";
import { startGoogleContactsOAuth } from "@/server/google-contacts/oauth";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  clientId: z.string().trim().min(8).max(300),
  clientSecret: z.string().trim().min(8).max(500),
});

export const POST = withAuth(async (session, req: Request) => {
  if (!googleContactsEnabled()) return apiError(404, "feature_disabled", "Función desactivada");
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo el propietario configura Google Contacts");
  }
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  const result = await startGoogleContactsOAuth({
    ...body.data,
    organizationId: session.organizationId,
    userId: session.userId,
  });
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
});
