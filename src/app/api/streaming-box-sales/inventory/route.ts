import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";
import { getInventory, StreamingBoxProviderError } from "@/server/streaming-box-sales/provider";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, req: Request) => {
  if (!streamingBoxSalesEnabled()) return apiError(404, "feature_disabled", "Ventas de Streaming Box desactivadas");
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo administración puede consultar inventario");
  const params = new URL(req.url).searchParams;
  const platformId = Number(params.get("platformId"));
  const page = Number(params.get("page") ?? "1");
  if (!Number.isSafeInteger(platformId) || platformId <= 0 || !Number.isSafeInteger(page) || page <= 0) {
    return apiError(422, "invalid_query", "La plataforma o página no es válida");
  }
  try {
    return Response.json(await getInventory(session.organizationId, platformId, page), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof StreamingBoxProviderError) {
      const status = error.code === "not_configured" ? 409 : error.code === "invalid_admin" ? 403 : 503;
      return apiError(status, error.code, error.message);
    }
    throw error;
  }
});
