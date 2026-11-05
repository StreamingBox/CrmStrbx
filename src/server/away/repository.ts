import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { AwayContext } from "@/lib/away-mode";

export async function awayContext(organizationId: string, conversationId: string, messageId: string): Promise<AwayContext | null> {
  const [row] = await getDb().select({
    channel: schema.conversation.channel, isGroup: schema.contact.isGroup, isTest: schema.conversation.isTest,
    isReseller: schema.contact.isReseller, resellerNumber: schema.contact.resellerNumber, name: schema.contact.name,
    personal: schema.contact.excludeFromGoogleSync, aiPaused: schema.contact.aiPaused,
    lineId: schema.conversation.whatsappWebAccountId,
    inboundId: schema.message.id, direction: schema.message.direction,
    waTimestamp: schema.message.waTimestamp, createdAt: schema.message.createdAt,
  }).from(schema.conversation).innerJoin(schema.contact, and(eq(schema.contact.id, schema.conversation.contactId), eq(schema.contact.organizationId, organizationId)))
    .innerJoin(schema.message, and(eq(schema.message.conversationId, schema.conversation.id), eq(schema.message.id, messageId), eq(schema.message.organizationId, organizationId)))
    .where(scoped(schema.conversation.organizationId, organizationId, eq(schema.conversation.id, conversationId))).limit(1);
  return row ? { ...row, timestamp: row.waTimestamp ?? row.createdAt, isReseller: row.isReseller || row.resellerNumber !== null || /\brevendedor\s*\d+/i.test(row.name) } : null;
}

export async function humanRepliedAfter(organizationId: string, conversationId: string, inboundId: string): Promise<boolean> {
  const [inbound] = await getDb().select({ createdAt: schema.message.createdAt }).from(schema.message)
    .where(scoped(schema.message.organizationId, organizationId, eq(schema.message.id, inboundId))).limit(1);
  if (!inbound) return true;
  const [human] = await getDb().select({ id: schema.message.id }).from(schema.message)
    .where(scoped(schema.message.organizationId, organizationId, eq(schema.message.conversationId, conversationId),
      eq(schema.message.direction, "out"), eq(schema.message.aiGenerated, false), sql`${schema.message.createdAt} >= ${inbound.createdAt}`)).limit(1);
  return Boolean(human);
}
