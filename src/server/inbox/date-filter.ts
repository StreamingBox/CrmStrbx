import { and, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { inboxDateBounds } from "@/lib/inbox-date-filter";

/** Predicado compartido por el historial buscado y la lista de chats. */
export function inboundConversationDateCondition(organizationId: string, date: string) {
  const range = inboxDateBounds(date);
  if (!range) throw new Error("Fecha inválida: usa AAAA-MM-DD");
  return and(eq(schema.contact.isGroup, false), sql`exists (
    select 1 from message received_on_day
    where received_on_day.organization_id = ${organizationId}
      and received_on_day.conversation_id = ${schema.conversation.id}
      and received_on_day.direction = 'in'
      and (
        (received_on_day.wa_timestamp >= ${range.start} and received_on_day.wa_timestamp < ${range.end})
        or (received_on_day.wa_timestamp is null and received_on_day.created_at >= ${range.start} and received_on_day.created_at < ${range.end})
      )
  )`);
}

/** Mensajes originales del cliente; importar hoy un mensaje viejo no cambia su día. */
export async function inboundConversationIdsOnDate(organizationId: string, date: string): Promise<string[]> {
  const range = inboxDateBounds(date);
  if (!range) throw new Error("Fecha inválida: usa AAAA-MM-DD");
  const rows = await getDb().selectDistinct({ id: schema.conversation.id })
    .from(schema.message)
    .innerJoin(schema.conversation, and(
      eq(schema.conversation.id, schema.message.conversationId),
      eq(schema.conversation.organizationId, schema.message.organizationId),
    ))
    .innerJoin(schema.contact, and(
      eq(schema.contact.id, schema.conversation.contactId),
      eq(schema.contact.organizationId, schema.conversation.organizationId),
    ))
    .where(scoped(schema.message.organizationId, organizationId,
      eq(schema.conversation.isTest, false), eq(schema.contact.isGroup, false), eq(schema.message.direction, "in"),
      or(
        and(gte(schema.message.waTimestamp, range.start), lt(schema.message.waTimestamp, range.end)),
        and(isNull(schema.message.waTimestamp), gte(schema.message.createdAt, range.start), lt(schema.message.createdAt, range.end)),
      ),
    ));
  return rows.map((row) => row.id);
}
