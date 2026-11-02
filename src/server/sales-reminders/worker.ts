import { and, asc, eq, inArray, isNull, lte, lt, or } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { bogotaDateOnly, isReminderSendTime } from "@/server/sales-reminders/dates";
import { SendError, sendText } from "@/server/inbox/send";
import { notifyAndroidDevices } from "@/server/notifications/push";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";
import { usesWhatsappWeb } from "@/server/whatsapp/transport";
import { getPhoneNumberIdByOrg } from "@/server/whatsapp/credentials";
import { isOriginalWhatsappLineAvailable } from "@/server/sales-reminders/line";
import { saleReminderMessage } from "@/server/sales-reminders/message";
import { isWhatsappWebAutomationPaused, suspendedWhatsappWebAccounts, manualOnlyWhatsappWebAccounts, whatsappAutomationPauseMessage } from "@/server/whatsapp-web/suspension";

const POLL_MS = 60_000;
const LEASE_MS = 10 * 60_000;
const RETRY_MS = 10 * 60_000;

let timer: ReturnType<typeof setTimeout> | null = null;
let busy = false;

async function stillOnOriginalLine(
  reminder: typeof schema.saleReminder.$inferSelect
): Promise<boolean> {
  const transport = usesWhatsappWeb() ? "web" : "meta";
  if (transport === "web" && reminder.sourceWhatsappWebAccountId) {
    const [conversation] = await getDb()
      .select({ whatsappWebAccountId: schema.conversation.whatsappWebAccountId })
      .from(schema.conversation)
      .where(scoped(
        schema.conversation.organizationId,
        reminder.organizationId,
        eq(schema.conversation.id, reminder.conversationId)
      ))
      .limit(1);
    return isOriginalWhatsappLineAvailable(reminder, transport, {
      webAccountId: conversation?.whatsappWebAccountId ?? null,
      phoneNumberId: null,
    });
  }
  if (transport === "meta" && reminder.sourcePhoneNumberId) {
    return isOriginalWhatsappLineAvailable(reminder, transport, {
      webAccountId: null,
      phoneNumberId: await getPhoneNumberIdByOrg(reminder.organizationId),
    });
  }
  return isOriginalWhatsappLineAvailable(reminder, transport, {
    webAccountId: null,
    phoneNumberId: null,
  });
}

async function sendReminder(reminder: typeof schema.saleReminder.$inferSelect, now: Date, today: string) {
  const db = getDb();
  const leaseUntil = new Date(now.getTime() + LEASE_MS);
  const [claim] = await db
    .update(schema.saleReminder)
    .set({
      status: "sending",
      attempts: reminder.attempts + 1,
      attemptedAt: now,
      nextAttemptAt: null,
      leaseUntil,
      updatedAt: now,
    })
    .where(
      scoped(
        schema.saleReminder.organizationId,
        reminder.organizationId,
        eq(schema.saleReminder.id, reminder.id),
        eq(schema.saleReminder.status, "pending")
      )
    );
  if (claim.affectedRows !== 1) return;

  if (usesWhatsappWeb() && isWhatsappWebAutomationPaused(reminder.sourceWhatsappWebAccountId)) {
    await db.update(schema.saleReminder).set({ status: "needs_review", leaseUntil: null,
      lastError: whatsappAutomationPauseMessage(reminder.sourceWhatsappWebAccountId), updatedAt: new Date() })
      .where(scoped(schema.saleReminder.organizationId, reminder.organizationId,
        eq(schema.saleReminder.id, reminder.id), eq(schema.saleReminder.status, "sending")));
    return;
  }

  if (!(await stillOnOriginalLine(reminder))) {
    await db
      .update(schema.saleReminder)
      .set({
        status: "needs_review",
        leaseUntil: null,
        lastError: "La línea original de WhatsApp ya no está disponible; verifica el chat antes de enviar",
        updatedAt: new Date(),
      })
      .where(
        scoped(
          schema.saleReminder.organizationId,
          reminder.organizationId,
          eq(schema.saleReminder.id, reminder.id),
          eq(schema.saleReminder.status, "sending")
        )
      );
    return;
  }

  const message = saleReminderMessage(reminder.platformName, reminder.expiresOn);
  try {
    await sendText({
      organizationId: reminder.organizationId,
      conversationId: reminder.conversationId,
      text: message,
      automated: true,
    });
    await db
      .update(schema.saleReminder)
      .set({
        status: "sent",
        sentAt: new Date(),
        leaseUntil: null,
        lastError: null,
        updatedAt: new Date(),
      })
      .where(
        scoped(
          schema.saleReminder.organizationId,
          reminder.organizationId,
          eq(schema.saleReminder.id, reminder.id),
          eq(schema.saleReminder.status, "sending")
        )
      );
    await notifyAndroidDevices(reminder.organizationId, {
      kind: "reminder_sent",
    });
  } catch (error) {
    const retryable =
      error instanceof SendError &&
      (error.code === "not_connected" || error.code === "reconnect_required") &&
      reminder.attempts < 24 &&
      today <= reminder.expiresOn;
    await db
      .update(schema.saleReminder)
      .set({
        status: retryable ? "pending" : "needs_review",
        nextAttemptAt: retryable ? new Date(Date.now() + RETRY_MS) : null,
        leaseUntil: null,
        lastError: retryable
          ? "WhatsApp no está conectado; se volverá a intentar"
          : `El envío no se confirmó (${error instanceof SendError ? error.code : "error"}); revisa el chat antes de reenviar`,
        updatedAt: new Date(),
      })
      .where(
        scoped(
          schema.saleReminder.organizationId,
          reminder.organizationId,
          eq(schema.saleReminder.id, reminder.id),
          eq(schema.saleReminder.status, "sending")
        )
      );
  }
}

async function pass(): Promise<void> {
  if (busy || !streamingBoxSalesEnabled()) return;
  busy = true;
  const db = getDb();
  const now = new Date();
  const today = bogotaDateOnly(now);

  try {
    // El barrido global solo enumera organizaciones. Todas las lecturas y
    // escrituras de recordatorios quedan limitadas explícitamente a cada tenant.
    const tenants = await db
      .select({ organizationId: schema.saleReminder.organizationId })
      .from(schema.saleReminder)
      .groupBy(schema.saleReminder.organizationId)
      .limit(500);

    for (const { organizationId } of tenants) {
      const tenantScope = (condition: Parameters<typeof scoped>[2]) =>
        scoped(schema.saleReminder.organizationId, organizationId, condition);

      const suspended = usesWhatsappWeb() ? [...new Set([...suspendedWhatsappWebAccounts(), ...manualOnlyWhatsappWebAccounts()])] : [];
      if (suspended.length) {
        // Revisión explícita: levantar la suspensión no debe soltar el atraso.
        await db.update(schema.saleReminder).set({ status: "needs_review", nextAttemptAt: null,
          leaseUntil: null, lastError: "Automatizaciones pausadas en esta línea; revisa el recordatorio antes de enviar", updatedAt: now })
          .where(scoped(schema.saleReminder.organizationId, organizationId,
            eq(schema.saleReminder.status, "pending"),
            inArray(schema.saleReminder.sourceWhatsappWebAccountId, suspended)));
      }

      await db
        .update(schema.saleReminder)
        .set({
          status: "needs_review",
          leaseUntil: null,
          lastError: "El servidor se reinició durante el envío; revisa el chat antes de reenviar",
          updatedAt: now,
        })
        .where(
          and(
            tenantScope(eq(schema.saleReminder.status, "sending")),
            lte(schema.saleReminder.leaseUntil, now)
          )
        );

      await db
        .update(schema.saleReminder)
        .set({
          status: "skipped",
          leaseUntil: null,
          lastError: "El vencimiento pasó antes de confirmar el recordatorio",
          updatedAt: now,
        })
        .where(
          and(
            tenantScope(eq(schema.saleReminder.status, "pending")),
            lt(schema.saleReminder.expiresOn, today)
          )
        );

      const due = await db
        .select()
        .from(schema.saleReminder)
        .where(
          and(
            tenantScope(eq(schema.saleReminder.status, "pending")),
            lte(schema.saleReminder.remindOn, today),
            or(
              isNull(schema.saleReminder.nextAttemptAt),
              lte(schema.saleReminder.nextAttemptAt, now)
            )
          )
        )
        .orderBy(asc(schema.saleReminder.remindOn), asc(schema.saleReminder.createdAt))
        .limit(1);
      const reminder = due[0];
      if (reminder && isReminderSendTime(now, reminder.remindOn, reminder.expiresOn)) {
        await sendReminder(reminder, now, today);
        break;
      }
    }
  } catch {
    // El siguiente sondeo retoma pendientes; no se registran datos del chat.
    console.error("[sales-reminders] falló la revisión periódica");
  } finally {
    busy = false;
  }
}

/** Solo una instancia del worker por proceso; procesa como máximo un envío por minuto. */
export function startSalesReminderWorker(): void {
  if (timer || !streamingBoxSalesEnabled()) return;
  const run = async () => {
    await pass();
    timer = setTimeout(run, POLL_MS);
    timer.unref?.();
  };
  void run();
  console.log("[boot] recordatorios de vencimiento por WhatsApp activos");
}
