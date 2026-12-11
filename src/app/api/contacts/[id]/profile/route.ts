import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { partsInTz } from "@/lib/time/slots";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { getContactById } from "@/server/contacts";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";
import { isSaleReminderExcluded } from "@/server/sales-reminders/exclusions";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
const ACTIVE_REMINDERS = ["pending", "sending", "needs_review"] as const;
const CANCELLABLE_REMINDERS = ["pending", "needs_review"] as const;

/** Datos del perfil pedidos solo al abrir su sección en la Bandeja. */
export const GET = withAuth(async (session, _req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const contact = await getContactById(session.organizationId, id);
  if (!contact) return apiError(404, "not_found", "Contacto no encontrado");

  const salesEnabled = streamingBoxSalesEnabled();
  const calendarEnabled = agendaEnabled();
  const db = getDb();

  const [purchases, reminders, bookingRows, settings] = await Promise.all([
    salesEnabled
      ? db
          .select({
            id: schema.saleReminder.id,
            purchaseOrderId: schema.saleReminder.orderId,
            orderCode: schema.saleReminder.orderCode,
            subscriptionId: schema.saleReminder.subscriptionId,
            accountId: schema.saleReminder.accountId,
            platformPriceId: schema.saleReminder.platformPriceId,
            platformName: schema.saleReminder.platformName,
            durationDays: schema.saleReminder.durationDays,
            soldOn: schema.saleReminder.soldOn,
            expiresOn: schema.saleReminder.expiresOn,
            totalCents: schema.streamingBoxSale.totalCents,
            currency: schema.streamingBoxSale.currency,
          })
          .from(schema.saleReminder)
          .innerJoin(
            schema.conversation,
            and(
              eq(schema.conversation.id, schema.saleReminder.conversationId),
              eq(schema.conversation.organizationId, session.organizationId),
              eq(schema.conversation.contactId, id),
              eq(schema.conversation.isTest, false)
            )
          )
          .leftJoin(
            schema.streamingBoxSale,
            and(
              eq(schema.streamingBoxSale.organizationId, session.organizationId),
              eq(schema.streamingBoxSale.orderId, schema.saleReminder.orderId)
            )
          )
          .where(scoped(schema.saleReminder.organizationId, session.organizationId))
          .orderBy(desc(schema.saleReminder.soldOn), desc(schema.saleReminder.createdAt))
          .limit(40)
      : Promise.resolve([]),
    salesEnabled
      ? db
          .select({
            id: schema.saleReminder.id,
            subscriptionId: schema.saleReminder.subscriptionId,
            orderCode: schema.saleReminder.orderCode,
            platformName: schema.saleReminder.platformName,
            remindOn: schema.saleReminder.remindOn,
            expiresOn: schema.saleReminder.expiresOn,
            status: schema.saleReminder.status,
          })
          .from(schema.saleReminder)
          .innerJoin(
            schema.conversation,
            and(
              eq(schema.conversation.id, schema.saleReminder.conversationId),
              eq(schema.conversation.organizationId, session.organizationId),
              eq(schema.conversation.contactId, id),
              eq(schema.conversation.isTest, false)
            )
          )
          .where(
            scoped(
              schema.saleReminder.organizationId,
              session.organizationId,
              inArray(schema.saleReminder.status, [...ACTIVE_REMINDERS])
            )
          )
          .orderBy(asc(schema.saleReminder.remindOn), asc(schema.saleReminder.createdAt))
          .limit(50)
      : Promise.resolve([]),
    calendarEnabled
      ? db
          .select({
            id: schema.booking.id,
            status: schema.booking.status,
            scheduledAt: schema.booking.scheduledAt,
            durationMinutes: schema.booking.durationMinutes,
            notes: schema.booking.notes,
            meetingLink: schema.booking.meetingLink,
          })
          .from(schema.booking)
          .where(
            scoped(
              schema.booking.organizationId,
              session.organizationId,
              eq(schema.booking.contactId, id),
              eq(schema.booking.kind, "session"),
              eq(schema.booking.isTest, false)
            )
          )
          .orderBy(desc(schema.booking.scheduledAt))
          .limit(20)
      : Promise.resolve([]),
    calendarEnabled ? getSettings(session.organizationId) : Promise.resolve(null),
  ]);

  const timezone = settings?.timezone ?? "America/Bogota";
  const visibleReminders = reminders
    .filter((reminder) => !isSaleReminderExcluded(reminder.platformName, reminder.subscriptionId))
    .map(({ id, orderCode, platformName, remindOn, expiresOn, status }) => ({
      id, orderCode, platformName, remindOn, expiresOn, status,
    }));
  return Response.json({
    canManageReminders: salesEnabled && canConfigure(session.role),
    salesEnabled,
    calendarEnabled,
    purchases,
    purchasesMayHaveMore: purchases.length === 40,
    reminders: visibleReminders,
    remindersMayHaveMore: reminders.length === 50,
    appointments: bookingRows.map((booking) => {
      const scheduledAtUtc = booking.scheduledAt.toISOString();
      const local = partsInTz(scheduledAtUtc, timezone);
      return {
        id: booking.id,
        status: booking.status,
        date: local.date,
        time: local.time,
        durationMinutes: booking.durationMinutes,
        notes: booking.notes,
        meetingLink: booking.meetingLink,
      };
    }),
    appointmentsMayHaveMore: bookingRows.length === 20,
  });
});

const disableSchema = z.object({ reminderId: z.string().min(1).max(200) });

/** Desactiva solo recordatorios aún programados o pendientes de revisión. */
export const PATCH = withAuth(async (session, req: Request, ctx: Params) => {
  if (!streamingBoxSalesEnabled()) {
    return apiError(404, "feature_disabled", "Ventas de Streaming Box desactivadas");
  }
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo el propietario o administrador puede cambiar recordatorios");
  }

  const { id: contactId } = await ctx.params;
  const body = await parseBody(req, disableSchema);
  if (!body.ok) return body.response;

  const [reminder] = await getDb()
    .select({ id: schema.saleReminder.id, status: schema.saleReminder.status })
    .from(schema.saleReminder)
    .innerJoin(
      schema.conversation,
      and(
        eq(schema.conversation.id, schema.saleReminder.conversationId),
        eq(schema.conversation.organizationId, session.organizationId),
        eq(schema.conversation.contactId, contactId),
        eq(schema.conversation.isTest, false)
      )
    )
    .where(
      scoped(
        schema.saleReminder.organizationId,
        session.organizationId,
        eq(schema.saleReminder.id, body.data.reminderId)
      )
    )
    .limit(1);

  if (!reminder) return apiError(404, "not_found", "Recordatorio no encontrado");
  if (!CANCELLABLE_REMINDERS.some((status) => status === reminder.status)) {
    return apiError(409, "reminder_not_pending", "Este recordatorio ya no se puede desactivar");
  }

  const [result] = await getDb()
    .update(schema.saleReminder)
    .set({
      status: "skipped",
      nextAttemptAt: null,
      leaseUntil: null,
      lastError: "Desactivado manualmente desde el perfil del cliente",
      updatedAt: new Date(),
    })
    .where(
      scoped(
        schema.saleReminder.organizationId,
        session.organizationId,
        eq(schema.saleReminder.id, reminder.id),
        inArray(schema.saleReminder.status, [...CANCELLABLE_REMINDERS])
      )
    );

  if (result.affectedRows !== 1) {
    return apiError(409, "reminder_not_pending", "El recordatorio cambió de estado; actualiza el perfil");
  }
  return Response.json({ ok: true });
});
