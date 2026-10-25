import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { recordStreamingBoxSale } from "@/server/streaming-box-sales/record";

export const dynamic = "force-dynamic";

const recordSchema = z.object({
  orderId: z.number().int().positive().safe(),
  orderCode: z.string().trim().min(1).max(191),
  total: z.number().finite().positive().max(20_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/),
}).strict();

export const POST = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo el propietario o administrador puede registrar ventas");
  }

  const body = await parseBody(req, recordSchema);
  if (!body.ok) return body.response;
  const result = await recordStreamingBoxSale({
    ...body.data,
    organizationId: session.organizationId,
  });
  return result.ok
    ? Response.json({ ok: true })
    : apiError(409, "sale_conflict", "El pedido ya está asociado a otra venta o importe");
});
