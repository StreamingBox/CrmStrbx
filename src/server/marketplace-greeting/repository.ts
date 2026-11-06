import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { GreetingContext } from "@/lib/marketplace-greeting";

export async function greetingContext(organizationId: string, conversationId: string): Promise<GreetingContext | null> {
  const db = getDb();
  const [[conversation], [first], outgoing, [latestInbound]] = await Promise.all([
    db.select({
      channel: schema.conversation.channel, isGroup: schema.contact.isGroup,
      isTest: schema.conversation.isTest, aiEnabled: schema.conversation.aiEnabled,
      aiPaused: schema.contact.aiPaused, handoffAt: schema.conversation.handoffAt,
      lineId: schema.conversation.whatsappWebAccountId,
    }).from(schema.conversation).innerJoin(schema.contact, and(
      eq(schema.contact.id, schema.conversation.contactId),
      eq(schema.contact.organizationId, schema.conversation.organizationId)
    )).where(scoped(schema.conversation.organizationId, organizationId, eq(schema.conversation.id, conversationId))).limit(1),
    db.select({ id: schema.message.id, direction: schema.message.direction, type: schema.message.type,
      text: schema.message.text, waTimestamp: schema.message.waTimestamp, createdAt: schema.message.createdAt })
      .from(schema.message).where(scoped(schema.message.organizationId, organizationId, eq(schema.message.conversationId, conversationId)))
      .orderBy(asc(sql`coalesce(${schema.message.waTimestamp}, ${schema.message.createdAt})`), asc(schema.message.createdAt), asc(schema.message.id)).limit(1),
    db.select({ id: schema.message.id }).from(schema.message)
      .where(scoped(schema.message.organizationId, organizationId, eq(schema.message.conversationId, conversationId), eq(schema.message.direction, "out"))).limit(1),
    db.select({ text: schema.message.text }).from(schema.message)
      .where(scoped(schema.message.organizationId, organizationId, eq(schema.message.conversationId, conversationId), eq(schema.message.direction, "in")))
      .orderBy(desc(sql`coalesce(${schema.message.waTimestamp}, ${schema.message.createdAt})`), desc(schema.message.createdAt)).limit(1),
  ]);
  return conversation ? {
    ...conversation, firstMessage: first ? { ...first, timestamp: first.waTimestamp ?? first.createdAt } : null,
    hasOutbound: outgoing.length > 0,
    latestInboundText: latestInbound?.text ?? null,
  } : null;
}
