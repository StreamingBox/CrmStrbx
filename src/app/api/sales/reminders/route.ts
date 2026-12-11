import { and, asc, eq, gte, lte } from "drizzle-orm";
import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getDb, schema } from "@/lib/db";
import { daysBetween, isIsoDate, MAX_RANGE_DAYS } from "@/lib/time/calendar";
import { scoped } from "@/lib/db/tenant";
import { saleReminderMessage } from "@/server/sales-reminders/message";
import { isSaleReminderExcluded } from "@/server/sales-reminders/exclusions";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";

export const dynamic = "force-dynamic";

/** Recordatorios de ventas del rango visible para el calendario. */
export const GET = withAuth(async (session, req: Request) => {
  if (!streamingBoxSalesEnabled()) {
    return apiError(404, "feature_disabled", "Ventas de Streaming Box desactivadas");
  }
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo el propietario o administrador puede ver los recordatorios");
  }

  const url = new URL(req.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!isIsoDate(from) || !isIsoDate(to)) {
    return apiError(422, "invalid_range", "Indica un rango de fechas válido");
  }
  const span = daysBetween(from, to);
  if (span < 0 || span >= MAX_RANGE_DAYS) {
    return apiError(422, "invalid_range", `El rango debe ser de 1 a ${MAX_RANGE_DAYS} días`);
  }

  const rows = await getDb()
    .select({
      id: schema.saleReminder.id,
      subscriptionId: schema.saleReminder.subscriptionId,
      conversationId: schema.saleReminder.conversationId,
      orderCode: schema.saleReminder.orderCode,
      platformName: schema.saleReminder.platformName,
      durationDays: schema.saleReminder.durationDays,
      soldOn: schema.saleReminder.soldOn,
      remindOn: schema.saleReminder.remindOn,
      expiresOn: schema.saleReminder.expiresOn,
      status: schema.saleReminder.status,
      attempts: schema.saleReminder.attempts,
      sentAt: schema.saleReminder.sentAt,
      lastError: schema.saleReminder.lastError,
      contactId: schema.contact.id,
      contactName: schema.contact.name,
      phone: schema.contact.phone,
    })
    .from(schema.saleReminder)
    .innerJoin(
      schema.conversation,
      and(
        eq(schema.conversation.id, schema.saleReminder.conversationId),
        eq(schema.conversation.organizationId, session.organizationId)
      )
    )
    .innerJoin(
      schema.contact,
      and(
        eq(schema.contact.id, schema.conversation.contactId),
        eq(schema.contact.organizationId, session.organizationId)
      )
    )
    .where(
      scoped(
        schema.saleReminder.organizationId,
        session.organizationId,
        gte(schema.saleReminder.remindOn, from),
        lte(schema.saleReminder.remindOn, to)
      )
    )
    .orderBy(
      asc(schema.saleReminder.remindOn),
      asc(schema.saleReminder.platformName),
      asc(schema.saleReminder.createdAt)
    );

  const visibleRows = rows.filter((row) => !isSaleReminderExcluded(row.platformName, row.subscriptionId));
  const rowsByGroup = new Map<string, typeof visibleRows>();
  for (const row of visibleRows.filter((item) => item.status === "pending")) {
    const key = `${row.conversationId}:${row.remindOn}`;
    rowsByGroup.set(key, [...(rowsByGroup.get(key) ?? []), row]);
  }
  const messageByGroup = new Map([...rowsByGroup].map(([key, group]) => [
    key,
    saleReminderMessage(group.map(({ platformName, expiresOn }) => ({ platformName, expiresOn }))),
  ]));

  return Response.json({
    reminders: visibleRows
      .map((row) => ({
        id: row.id,
        conversationId: row.conversationId,
        contact: { id: row.contactId, name: row.contactName, phone: row.phone },
        orderCode: row.orderCode,
        platformName: row.platformName,
        durationDays: row.durationDays,
        soldOn: row.soldOn,
        remindOn: row.remindOn,
        expiresOn: row.expiresOn,
        status: row.status,
        attempts: row.attempts,
        sentAt: row.sentAt?.toISOString() ?? null,
        lastError: row.lastError,
        message: row.status === "pending"
          ? messageByGroup.get(`${row.conversationId}:${row.remindOn}`) ?? saleReminderMessage([{ platformName: row.platformName, expiresOn: row.expiresOn }])
          : saleReminderMessage([{ platformName: row.platformName, expiresOn: row.expiresOn }]),
      })),
  });
});
