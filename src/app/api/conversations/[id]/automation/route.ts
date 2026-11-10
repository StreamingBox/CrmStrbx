import { and, desc, eq, or, isNull } from "drizzle-orm";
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
  return Response.json({ reason: state.reason, events }, { headers: { "Cache-Control": "no-store" } });
});
