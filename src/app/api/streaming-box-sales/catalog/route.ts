import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";
import { getCatalog, StreamingBoxProviderError } from "@/server/streaming-box-sales/provider";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!streamingBoxSalesEnabled()) return apiError(404, "feature_disabled", "Ventas de Streaming Box desactivadas");
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo administración puede consultar el catálogo");
  try {
    return Response.json(await getCatalog(session.organizationId), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof StreamingBoxProviderError) {
      const status = error.code === "not_configured" ? 409 : error.code === "invalid_admin" ? 403 : 503;
      return apiError(status, error.code, error.message);
    }
    throw error;
  }
});
