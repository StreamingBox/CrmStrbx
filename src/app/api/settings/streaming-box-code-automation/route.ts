import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import {
  deleteStreamingBoxCodeAutomation,
  getStreamingBoxCodeAutomation,
  saveStreamingBoxCodeAutomation,
  StreamingBoxCodeAutomationError,
} from "@/server/streaming-box-codes/automation";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  email: z.string().email().max(254).optional(),
  password: z.string().min(1).max(512).optional(),
  enabled: z.boolean(),
}).strict();

export const GET = withAuth(async (session) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo administración puede configurar la automatización de códigos");
  return Response.json(await getStreamingBoxCodeAutomation(session.organizationId), {
    headers: { "Cache-Control": "no-store" },
  });
});

export const PUT = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo administración puede configurar la automatización de códigos");
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  try {
    return Response.json(await saveStreamingBoxCodeAutomation({
      organizationId: session.organizationId,
      ...body.data,
    }), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof StreamingBoxCodeAutomationError) {
      const status = error.code === "provider_unavailable" ? 503 : error.code === "not_configured" ? 409 : 422;
      const message = error.code === "provider_unavailable"
        ? "Streaming Box no está disponible ahora. No se guardó el acceso."
        : error.code === "not_configured"
          ? "Ingresa la cuenta administradora de Streaming Box para activar esta función."
          : "No se pudo validar la cuenta administradora. Si cambiaste el correo, vuelve a ingresar la contraseña; no se guardaron los cambios.";
      return apiError(status, error.code, message);
    }
    throw error;
  }
});

export const DELETE = withAuth(async (session) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo administración puede desconectar la automatización de códigos");
  await deleteStreamingBoxCodeAutomation(session.organizationId);
  return Response.json({ configured: false, enabled: false, email: null });
});
