import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";
import { executeStreamingBoxSalesOperation } from "@/server/streaming-box-sales/operations";
import { StreamingBoxProviderError } from "@/server/streaming-box-sales/provider";
import type { SessionContext } from "@/lib/auth/session";

const saleSchema = z.object({
  type: z.literal("sale"),
  userId: z.number().int().positive().safe(),
  items: z.array(z.object({
    accountId: z.number().int().positive().safe(),
    platformPriceId: z.number().int().positive().safe(),
  }).strict()).min(1).max(10).refine((items) => new Set(items.map((item) => item.accountId)).size === items.length),
}).strict();
const renewalSchema = z.object({
  type: z.literal("renewal"),
  subscriptionId: z.number().int().positive().safe(),
}).strict();
const operationSchema = z.discriminatedUnion("type", [saleSchema, renewalSchema]);

export async function handleStreamingBoxSaleOperation(
  session: SessionContext,
  req: Request,
  conversationId: string | null
): Promise<Response> {
  if (!streamingBoxSalesEnabled()) return apiError(404, "feature_disabled", "Ventas de Streaming Box desactivadas");
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo administración puede vender o renovar cuentas");
  const key = req.headers.get("idempotency-key")?.trim() ?? "";
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(key)) return apiError(400, "invalid_idempotency_key", "Falta una clave idempotente válida");
  const body = await parseBody(req, operationSchema);
  if (!body.ok) return body.response;
  if (body.data.type === "renewal" && !conversationId) {
    return apiError(422, "renewal_requires_conversation", "La renovación debe iniciarse desde el perfil del cliente en su chat");
  }
  try {
    const result = await executeStreamingBoxSalesOperation({
      organizationId: session.organizationId,
      actorUserId: session.userId,
      conversationId,
      idempotencyKey: key,
      request: body.data,
    });
    const status = ["sending", "requested"].includes(result.state) ? 202 : 200;
    return Response.json(result, { status, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof StreamingBoxProviderError) {
      const status = error.status ?? (error.code === "not_configured" ? 409 : error.code === "invalid_admin" ? 403 : 503);
      return apiError(status, error.code, error.message);
    }
    const message = error instanceof Error ? error.message : "No se pudo procesar la operación.";
    return apiError(409, "operation_conflict", message);
  }
}
