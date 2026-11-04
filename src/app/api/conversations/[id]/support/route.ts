import { z } from "zod";
import { eq } from "drizzle-orm";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";
import { handleSupportTicket, SupportDeliveryError } from "@/server/streaming-box-support/delivery";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string }> };
const positiveId = z.number().int().positive().max(2_147_483_647);
const bodySchema = z.object({
  action: z.enum(["register", "deliver"]),
  ticket: z.object({
    id: positiveId, subscriptionId: positiveId,
    status: z.string().max(30), resolutionType: z.string().max(30).nullable(),
    resolutionMessage: z.string().max(20_000), newAccountId: positiveId.nullable(),
  }).strict(),
}).strict();

export const GET = withAuth(async (session, _req: Request, ctx: Params) => {
  if (!streamingBoxSalesEnabled()) return apiError(404, "feature_disabled", "Soporte desactivado");
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo administradores pueden gestionar soporte");
  const { id } = await ctx.params;
  const t = schema.streamingBoxSupportDelivery;
  const tickets = await getDb().select({ ticketId: t.ticketId, status: t.status, messageId: t.messageId })
    .from(t).where(scoped(t.organizationId, session.organizationId, eq(t.conversationId, id)));
  return Response.json({ tickets });
});

export const POST = withAuth(async (session, req: Request, ctx: Params) => {
  if (!streamingBoxSalesEnabled()) return apiError(404, "feature_disabled", "Soporte desactivado");
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo administradores pueden gestionar soporte");
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  const { id } = await ctx.params;
  try {
    return Response.json(await handleSupportTicket({ organizationId: session.organizationId, conversationId: id, ...body.data }));
  } catch (error) {
    if (error instanceof SupportDeliveryError) return apiError(error.status, error.code, error.message);
    throw error;
  }
});
