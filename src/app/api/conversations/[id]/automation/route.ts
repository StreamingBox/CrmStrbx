import { and, desc, eq, or, isNull, sql } from "drizzle-orm";
import { apiError, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { automationState } from "@/server/dispatch/audit";
export const dynamic = "force-dynamic";
export const GET = withAuth(async (session, _request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const state = await automationState(session.organizationId, id);
  if (!state) return apiError(404, "not_found", "Conversación no encontrada");
  const events = await getDb().select({ kind: schema.automationEvent.kind, reason: schema.automationEvent.reason, actorId: schema.automationEvent.actorId, createdAt: schema.automationEvent.createdAt })
    .from(schema.automationEvent).where(and(eq(schema.automationEvent.organizationId, session.organizationId), or(eq(schema.automationEvent.conversationId, id), isNull(schema.automationEvent.conversationId))))
    .orderBy(desc(schema.automationEvent.createdAt), desc(schema.automationEvent.id)).limit(15);
  const [latestInbound] = await getDb().select({ id: schema.message.id }).from(schema.message)
    .where(and(eq(schema.message.organizationId, session.organizationId), eq(schema.message.conversationId, id), eq(schema.message.direction, "in")))
    .orderBy(desc(sql`COALESCE(${schema.message.waTimestamp}, ${schema.message.createdAt})`), desc(schema.message.createdAt), desc(schema.message.id)).limit(1);
  const [codeRequest] = latestInbound ? await getDb().select({ status: schema.streamingBoxCodeRequest.status, createdAt: schema.streamingBoxCodeRequest.createdAt, updatedAt: schema.streamingBoxCodeRequest.updatedAt })
    .from(schema.streamingBoxCodeRequest).where(and(
      eq(schema.streamingBoxCodeRequest.organizationId, session.organizationId),
      eq(schema.streamingBoxCodeRequest.conversationId, id),
      eq(schema.streamingBoxCodeRequest.inboundMessageId, latestInbound.id),
    )).limit(1) : [];
  const codeStatus = codeRequest?.status === "requesting"
    && Date.now() - codeRequest.updatedAt.getTime() > 2 * 60_000
    ? "stalled"
    : codeRequest?.status;
  return Response.json({ reason: state.reason, events, codeRequest: codeRequest ? {
    status: codeStatus,
    createdAt: codeRequest.createdAt,
  } : null }, { headers: { "Cache-Control": "no-store" } });
});
