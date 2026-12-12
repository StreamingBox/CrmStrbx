import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";
import { searchUsers, StreamingBoxProviderError } from "@/server/streaming-box-sales/provider";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, req: Request) => {
  if (!streamingBoxSalesEnabled()) return apiError(404, "feature_disabled", "Ventas de Streaming Box desactivadas");
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo administración puede buscar clientes");
  const query = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < 1 || query.length > 120) return apiError(422, "invalid_query", "Indica un término de búsqueda válido");
  try {
    return Response.json(await searchUsers(session.organizationId, query), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof StreamingBoxProviderError) {
      const status = error.code === "not_configured" ? 409 : error.code === "invalid_admin" ? 403 : 503;
      return apiError(status, error.code, error.message);
    }
    throw error;
  }
});
