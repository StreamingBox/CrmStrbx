import { and, desc, eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/** IDs nativos de los últimos entrantes pendientes, para emitir recibos de lectura por QR. */
export async function getUnreadWhatsappMessageIds(
  organizationId: string,
  conversationId: string,
  unreadCount: number
): Promise<string[]> {
  const limit = Math.max(1, Math.min(500, Math.trunc(unreadCount)));
  const rows = await getDb()
    .select({ waMessageId: schema.message.waMessageId })
    .from(schema.message)
    .where(and(
      eq(schema.message.organizationId, organizationId),
      eq(schema.message.conversationId, conversationId),
      eq(schema.message.direction, "in"),
      isNotNull(schema.message.waMessageId)
    ))
    .orderBy(desc(schema.message.createdAt), desc(schema.message.id))
    .limit(limit);
  return rows.flatMap((row) => row.waMessageId ? [row.waMessageId] : []);
}
