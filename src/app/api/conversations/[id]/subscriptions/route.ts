import { and, desc, eq } from "drizzle-orm";
import { apiError, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
export const dynamic = "force-dynamic";
export const GET = withAuth(async (session, _request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const [conversation] = await getDb().select({ id: schema.conversation.id }).from(schema.conversation)
    .where(and(eq(schema.conversation.organizationId, session.organizationId), eq(schema.conversation.id, id))).limit(1);
  if (!conversation) return apiError(404, "not_found", "Conversación no encontrada");
  const subscriptions = await getDb().select({ id: schema.saleReminder.subscriptionId, platform: schema.saleReminder.platformName, expiresOn: schema.saleReminder.expiresOn })
    .from(schema.saleReminder).where(and(eq(schema.saleReminder.organizationId, session.organizationId), eq(schema.saleReminder.conversationId, id)))
    .orderBy(desc(schema.saleReminder.expiresOn)).limit(50);
  return Response.json({ subscriptions }, { headers: { "Cache-Control": "no-store" } });
});
