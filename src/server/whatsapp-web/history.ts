import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

/** Una lectura por lote sustituye resolver contacto e insertar cada duplicado. */
export async function knownWhatsappWebMessages(organizationId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return getDb().select({
    waMessageId: schema.message.waMessageId,
    mediaAssetId: schema.message.mediaAssetId,
    fetchStatus: schema.mediaAsset.fetchStatus,
    needsContentRecovery: sql<boolean>`(${schema.message.type} = 'text'
      and nullif(trim(${schema.message.text}), '') is null
      and ${schema.message.mediaAssetId} is null
      and ${schema.message.error} is null
      and ${schema.message.replyToMessageId} is null and ${schema.message.replyToText} is null)`,
  }).from(schema.message).leftJoin(schema.mediaAsset, and(
    eq(schema.message.mediaAssetId, schema.mediaAsset.id),
    eq(schema.message.organizationId, schema.mediaAsset.organizationId)
  )).where(scoped(schema.message.organizationId, organizationId,
    inArray(schema.message.waMessageId, ids)));
}

export function prioritizeWhatsappChats<T extends { unreadCount: number; timestamp?: number }>(chats: T[]): T[] {
  return [...chats].sort((left, right) =>
    Number(right.unreadCount > 0) - Number(left.unreadCount > 0)
    || (right.timestamp ?? 0) - (left.timestamp ?? 0)
  );
}
