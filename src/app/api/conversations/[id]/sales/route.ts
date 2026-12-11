import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";
import { registerChatSale } from "@/server/sales-reminders/record";
import { recordStreamingBoxSale } from "@/server/streaming-box-sales/record";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const saleSchema = z.object({
  orderId: z.number().int().positive().safe(),
  orderCode: z.string().trim().min(1).max(191),
  total: z.number().finite().positive().max(20_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/),
  items: z
    .array(
      z.object({
        subscriptionId: z.number().int().positive().safe(),
        accountId: z.number().int().positive().safe(),
        platformPriceId: z.number().int().positive().safe(),
        platformName: z.string().trim().min(1).max(191),
        durationDays: z.number().int().min(1).max(3660),
      }).strict()
    )
    .min(1)
    .max(10)
    .refine(
      (items) => new Set(items.map((item) => item.subscriptionId)).size === items.length,
      "Cada suscripción debe aparecer una sola vez"
    ),
  renewal: z.object({
    fromOrderId: z.number().int().positive().safe(),
    expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
      const date = new Date(`${value}T12:00:00.000Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    }),
  }).strict().optional(),
}).strict().refine((body) => !body.renewal || body.items.length === 1, {
  message: "Una renovación debe actualizar una sola suscripción del cliente",
});

export const POST = withAuth(async (session, req: Request, ctx: Params) => {
  if (!streamingBoxSalesEnabled()) {
    return apiError(404, "feature_disabled", "Ventas de Streaming Box desactivadas");
  }
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo el propietario o administrador puede registrar ventas");
  }

  const { id: conversationId } = await ctx.params;
  const body = await parseBody(req, saleSchema);
  if (!body.ok) return body.response;

  const result = await registerChatSale({
    organizationId: session.organizationId,
    actorUserId: session.userId,
    conversationId,
    ...body.data,
  });
  if (!result.ok) {
    return result.reason === "conversation_not_found"
      ? apiError(404, "conversation_not_found", "No se encontró un chat individual de WhatsApp")
      : apiError(409, "sale_conflict", "La suscripción ya está asociada a otra venta o conversación");
  }
  const saleRecord = await recordStreamingBoxSale({
    organizationId: session.organizationId,
    conversationId,
    orderId: body.data.orderId,
    orderCode: body.data.orderCode,
    total: body.data.total,
    currency: body.data.currency,
  });
  if (!saleRecord.ok) {
    return apiError(409, "sale_conflict", "El pedido ya está asociado a otro chat o importe");
  }
  return Response.json(result);
});
