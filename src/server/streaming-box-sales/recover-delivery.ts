import { and, desc, eq, inArray, like } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { bogotaDateOnly, saleReminderDatesForExpiry } from "@/server/sales-reminders/dates";
import { saleReminderExclusionReason } from "@/server/sales-reminders/exclusions";
import { deliveredOrderReference, deliveredProfileNumber } from "@/server/streaming-box-sales/delivered-reference";
import { verifyDeliveredOrder } from "@/server/streaming-box-sales/provider";
import { usesWhatsappWeb } from "@/server/whatsapp/transport";
import { getPhoneNumberIdByOrg } from "@/server/whatsapp/credentials";

async function deliveryRows(organizationId: string, contactId: string, messageId?: string) {
  return getDb().select({
    id: schema.message.id,
    text: schema.message.text,
    conversationId: schema.conversation.id,
    whatsappWebAccountId: schema.conversation.whatsappWebAccountId,
  }).from(schema.message)
    .innerJoin(schema.conversation, and(
      eq(schema.conversation.id, schema.message.conversationId),
      eq(schema.conversation.organizationId, organizationId),
      eq(schema.conversation.contactId, contactId),
      eq(schema.conversation.channel, "whatsapp"),
      eq(schema.conversation.isTest, false),
    ))
    .innerJoin(schema.contact, and(
      eq(schema.contact.id, schema.conversation.contactId),
      eq(schema.contact.organizationId, organizationId),
      eq(schema.contact.isGroup, false),
    ))
    .where(scoped(schema.message.organizationId, organizationId,
      eq(schema.message.direction, "out"),
      inArray(schema.message.status, ["sent", "delivered", "read"]),
      like(schema.message.text, "%Orden:%"),
      ...(messageId ? [eq(schema.message.id, messageId)] : []),
    )).orderBy(desc(schema.message.createdAt)).limit(messageId ? 1 : 100);
}

/** Muestra referencias, sin exponer el contenido de la entrega ni credenciales. */
export async function recoverableDeliveries(organizationId: string, contactId: string) {
  const rows = await deliveryRows(organizationId, contactId);
  const candidates = rows.flatMap((row) => {
    const reference = deliveredOrderReference(row.text);
    return reference ? [{ messageId: row.id, ...reference }] : [];
  });
  if (!candidates.length) return [];
  const existing = await getDb().select({ subscriptionId: schema.saleReminder.subscriptionId })
    .from(schema.saleReminder).where(scoped(schema.saleReminder.organizationId, organizationId,
      inArray(schema.saleReminder.subscriptionId, [...new Set(candidates.map((item) => item.subscriptionId))])));
  const registered = new Set(existing.map((row) => row.subscriptionId));
  const seen = new Set<number>();
  return candidates.filter((item) => {
    if (registered.has(item.subscriptionId) || seen.has(item.subscriptionId)) return false;
    seen.add(item.subscriptionId);
    return true;
  });
}

/** Recupera solo referencias salientes verificadas por el proveedor. No cobra ni envía mensajes. */
export async function recoverDeliveredSale(organizationId: string, contactId: string, messageId: string) {
  const [row] = await deliveryRows(organizationId, contactId, messageId);
  const reference = deliveredOrderReference(row?.text ?? null);
  if (!row || !reference) return { ok: false as const, reason: "not_found" as const };
  const order = await verifyDeliveredOrder(organizationId, reference);
  if (!order) return { ok: false as const, reason: "unverified" as const };
  const soldAt = new Date(order.created_at);
  const expiresOn = order.expires_at.slice(0, 10);
  if (!Number.isFinite(soldAt.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) {
    return { ok: false as const, reason: "unverified" as const };
  }
  let dates: ReturnType<typeof saleReminderDatesForExpiry>;
  try {
    dates = saleReminderDatesForExpiry(soldAt, order.days, expiresOn);
  } catch {
    return { ok: false as const, reason: "unverified" as const };
  }
  const exclusion = saleReminderExclusionReason(order.platformName, reference.subscriptionId);
  const pastReminder = dates.remindOn <= bogotaDateOnly(new Date());
  const sourceWhatsappWebAccountId = usesWhatsappWeb() ? row.whatsappWebAccountId : null;
  const sourcePhoneNumberId = usesWhatsappWeb() ? null : await getPhoneNumberIdByOrg(organizationId);
  return getDb().transaction(async (tx) => {
    const [existing] = await tx.select({ id: schema.saleReminder.id })
      .from(schema.saleReminder).where(scoped(schema.saleReminder.organizationId, organizationId,
        eq(schema.saleReminder.subscriptionId, reference.subscriptionId))).limit(1);
    if (existing) return { ok: false as const, reason: "already_registered" as const };
    await tx.insert(schema.saleReminder).values({
      id: newId("saleReminder"), organizationId, conversationId: row.conversationId,
      sourceWhatsappWebAccountId, sourcePhoneNumberId,
      orderId: order.purchaseOrderId, orderCode: order.orderCode,
      subscriptionId: reference.subscriptionId, accountId: order.accountId,
      platformPriceId: order.platformPriceId, platformName: order.platformName,
      durationDays: order.days, ...dates,
      status: exclusion || pastReminder ? "skipped" : "pending",
      lastError: exclusion ?? (pastReminder ? "Recordatorio anterior a la recuperación; revisar manualmente" : null),
    });
    return { ok: true as const };
  });
}

/** Relaciona el perfil visible con el pedido y la suscripción de la entrega. */
export async function deliveryProfileNumbers(organizationId: string, contactId: string) {
  const rows = await deliveryRows(organizationId, contactId);
  const profiles = new Map<string, number>();
  for (const row of rows) {
    const reference = deliveredOrderReference(row.text);
    const profile = deliveredProfileNumber(row.text);
    if (reference && profile !== null) {
      const key = `${reference.orderCode}:${reference.subscriptionId}`;
      if (!profiles.has(key)) profiles.set(key, profile);
    }
  }
  return profiles;
}
