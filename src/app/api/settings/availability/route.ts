import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { AWAY_MESSAGE } from "@/lib/away-mode";
import { getAwaySettings, setAwaySettings } from "@/server/away/settings";

export const dynamic = "force-dynamic";
export const GET = withAuth(async (session) => {
  const settings = await getAwaySettings(session.organizationId);
  return Response.json({ enabled: settings.enabled, message: AWAY_MESSAGE });
});
const input = z.object({ enabled: z.boolean() }).strict();
export const PUT = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo el propietario o administrador puede cambiar la disponibilidad");
  const body = await parseBody(req, input); if (!body.ok) return body.response;
  const settings = await setAwaySettings(session.organizationId, body.data.enabled);
  return Response.json({ enabled: settings.enabled, message: AWAY_MESSAGE });
});
