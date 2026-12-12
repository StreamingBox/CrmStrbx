import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { isAuthorizedSalesOperator } from "@/lib/streaming-box-sales/operator";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";
import { getSalesBootstrap, StreamingBoxProviderError } from "@/server/streaming-box-sales/provider";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!streamingBoxSalesEnabled()) return apiError(404, "feature_disabled", "Ventas de Streaming Box desactivadas");
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo administración puede vender desde Streaming Box");
  try {
    const bootstrap = await getSalesBootstrap(session.organizationId);
    if (!isAuthorizedSalesOperator({ email: bootstrap.user.email, role: bootstrap.user.role })) {
      return apiError(403, "forbidden", "La cuenta de Streaming Box configurada no está autorizada para vender desde el CRM");
    }
    return Response.json(bootstrap, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof StreamingBoxProviderError) {
      const status = error.code === "not_configured" ? 409 : error.code === "invalid_admin" ? 403 : 503;
      return apiError(status, error.code, error.message);
    }
    throw error;
  }
});
