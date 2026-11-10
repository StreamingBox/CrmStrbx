import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

/** El menú necesita un total, sin cargar contactos, mensajes ni etiquetas. */
export async function getUnreadCount(organizationId: string): Promise<number> {
  const [row] = await getDb()
    .select({ total: sql<number>`coalesce(sum(${schema.conversation.unreadCount}), 0)` })
    .from(schema.conversation)
    .where(scoped(
      schema.conversation.organizationId,
      organizationId,
      eq(schema.conversation.isTest, false),
      sql`NOT EXISTS(SELECT 1 FROM contact ct WHERE ct.organization_id=${organizationId} AND ct.id=${schema.conversation.contactId} AND ct.is_system=1)`
    ));
  return Number(row?.total ?? 0);
}
