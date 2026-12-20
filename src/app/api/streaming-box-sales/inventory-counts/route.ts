import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";
import { getInventoryCounts, StreamingBoxProviderError } from "@/server/streaming-box-sales/provider";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  platformIds: z.array(z.number().int().positive()).min(1).max(100)
    .transform((ids) => [...new Set(ids)]),
});

export const POST = withAuth(async (session, req: Request) => {
  if (!streamingBoxSalesEnabled()) return apiError(404, "feature_disabled", "Ventas de Streaming Box desactivadas");
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo administración puede consultar inventario");
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  try {
    const counts = await getInventoryCounts(session.organizationId, body.data.platformIds);
    return Response.json({ counts }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof StreamingBoxProviderError) {
      const status = error.code === "not_configured" ? 409 : error.code === "invalid_admin" ? 403 : 503;
      return apiError(status, error.code, error.message);
    }
    throw error;
  }
});
