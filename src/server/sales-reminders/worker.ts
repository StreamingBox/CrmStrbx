import { and, asc, eq, gte, inArray, isNull, like, lte, lt, notInArray, or, sql } from "drizzle-orm";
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
import {
  SALE_REMINDER_EXCLUDED_SUBSCRIPTION_IDS,
  isSaleReminderExcluded,
  saleReminderExclusionReason,
} from "@/server/sales-reminders/exclusions";
import { isWhatsappWebAutomationPaused, suspendedWhatsappWebAccounts, manualOnlyWhatsappWebAccounts, whatsappAutomationPauseMessage } from "@/server/whatsapp-web/suspension";
import { listWhatsappWebAccounts, WHATSAPP_RUST_PILOT_ACCOUNT_ID } from "@/server/whatsapp-web/accounts";
import { whatsappWebSnapshot } from "@/server/whatsapp-web/client";
import { getWhatsappRustSnapshot, whatsappRustEnabled } from "@/server/whatsapp-rust/client";
import { streamingBoxOrderIsActive } from "@/server/streaming-box-codes/automation";
import {
  SALE_REMINDER_ORDER_CHECK_FAILED_REASON,
  SALE_REMINDER_ORDER_UNAVAILABLE_REASON,
} from "@/server/sales-reminders/reasons";

const POLL_MS = 60_000;
const LEASE_MS = 10 * 60_000;
const RETRY_MS = 10 * 60_000;
const EXCLUDED_REMINDER_STATUSES = ["pending", "needs_review"] as const;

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

async function skipExcludedReminders(organizationId: string, now: Date) {
  const db = getDb();
  const candidates = await db
    .select({
      id: schema.saleReminder.id,
      subscriptionId: schema.saleReminder.subscriptionId,
      platformName: schema.saleReminder.platformName,
    })
    .from(schema.saleReminder)
    .where(
      scoped(
        schema.saleReminder.organizationId,
        organizationId,
        inArray(schema.saleReminder.status, [...EXCLUDED_REMINDER_STATUSES]),
        or(
          inArray(schema.saleReminder.subscriptionId, [...SALE_REMINDER_EXCLUDED_SUBSCRIPTION_IDS]),
          like(sql`LOWER(${schema.saleReminder.platformName})`, "%chatgpt%"),
          like(sql`LOWER(${schema.saleReminder.platformName})`, "%youtube%"),
          like(sql`LOWER(${schema.saleReminder.platformName})`, "%capcut%"),
          like(sql`LOWER(${schema.saleReminder.platformName})`, "%paramount%")
        )
      )
    );
  const excludedIds = candidates
    .filter((row) => isSaleReminderExcluded(row.platformName, row.subscriptionId))
    .map((row) => row.id);
  if (excludedIds.length === 0) return;

  await db
    .update(schema.saleReminder)
    .set({
      status: "skipped",
      nextAttemptAt: null,
      leaseUntil: null,
      lastError: "Recordatorio excluido por configuración de suscripción",
      updatedAt: now,
    })
    .where(
      scoped(
        schema.saleReminder.organizationId,
        organizationId,
        inArray(schema.saleReminder.id, excludedIds),
        inArray(schema.saleReminder.status, [...EXCLUDED_REMINDER_STATUSES])
      )
    );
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

  const exclusionReason = saleReminderExclusionReason(reminder.platformName, reminder.subscriptionId);
  if (exclusionReason) {
    await db.update(schema.saleReminder).set({
      status: "skipped",
      nextAttemptAt: null,
      leaseUntil: null,
      lastError: exclusionReason,
      updatedAt: new Date(),
    }).where(scoped(
      schema.saleReminder.organizationId,
      reminder.organizationId,
      eq(schema.saleReminder.id, reminder.id),
      eq(schema.saleReminder.status, "sending")
    ));
    return;
  }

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

  try {
    const active = await streamingBoxOrderIsActive({
      organizationId: reminder.organizationId,
      orderId: reminder.orderId,
      orderCode: reminder.orderCode,
      subscriptionId: reminder.subscriptionId,
    });
    if (!active) {
      await db.update(schema.saleReminder).set({
        status: "skipped",
        nextAttemptAt: null,
        leaseUntil: null,
        lastError: SALE_REMINDER_ORDER_UNAVAILABLE_REASON,
        updatedAt: new Date(),
      }).where(scoped(
        schema.saleReminder.organizationId,
        reminder.organizationId,
        eq(schema.saleReminder.id, reminder.id),
        eq(schema.saleReminder.status, "sending")
      ));
      return;
    }
  } catch {
    await db.update(schema.saleReminder).set({
      status: "needs_review",
      nextAttemptAt: null,
      leaseUntil: null,
      lastError: SALE_REMINDER_ORDER_CHECK_FAILED_REASON,
      updatedAt: new Date(),
    }).where(scoped(
      schema.saleReminder.organizationId,
      reminder.organizationId,
      eq(schema.saleReminder.id, reminder.id),
      eq(schema.saleReminder.status, "sending")
    ));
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

/**
 * Una suspensión puede mandar recordatorios futuros a revisión. Al quedar lista
 * la misma sesión QR, se recuperan únicamente esos bloqueos conocidos: nunca
 * avisos vencidos, errores de envío incierto ni líneas manuales/suspendidas.
 */
async function reactivateFutureReminders(organizationId: string, today: string, now: Date) {
  if (!usesWhatsappWeb()) return;

  const accounts = await listWhatsappWebAccounts(organizationId);
  const rustAccount = accounts.find((account) => account.id === WHATSAPP_RUST_PILOT_ACCOUNT_ID && account.connector === "rust");
  const rustSnapshot = rustAccount && whatsappRustEnabled()
    ? await getWhatsappRustSnapshot().catch(() => null)
    : null;
  const readyAccountIds = accounts.filter((account) => {
    if (isWhatsappWebAutomationPaused(account.id, account.phone)) return false;
    if (account.connector === "rust") {
      return account.id === WHATSAPP_RUST_PILOT_ACCOUNT_ID &&
        rustSnapshot?.state === "ready" &&
        rustSnapshot.phone?.replace(/\D/g, "") === account.phone?.replace(/\D/g, "");
    }
    if (!account.autoConnect) return false;
    const snapshot = whatsappWebSnapshot(account.id, account.phone);
    return snapshot.state === "ready" && !snapshot.error && !snapshot.manualOnly;
  }).map((account) => account.id);
  if (readyAccountIds.length === 0) return;

  const pauseReason = or(
    like(schema.saleReminder.lastError, "%Automatizaciones pausadas en esta línea%"),
    like(schema.saleReminder.lastError, "%restricciones de WhatsApp%"),
    and(
      eq(schema.saleReminder.sourceWhatsappWebAccountId, WHATSAPP_RUST_PILOT_ACCOUNT_ID),
      like(schema.saleReminder.lastError, "%message_limit%")
    )
  );
  await getDb()
    .update(schema.saleReminder)
    .set({
      status: "pending",
      nextAttemptAt: null,
      leaseUntil: null,
      lastError: null,
      updatedAt: now,
    })
    .where(
      scoped(
        schema.saleReminder.organizationId,
        organizationId,
        and(
          eq(schema.saleReminder.status, "needs_review"),
          inArray(schema.saleReminder.sourceWhatsappWebAccountId, readyAccountIds),
          gte(schema.saleReminder.remindOn, today),
          gte(schema.saleReminder.expiresOn, today),
          pauseReason
        )
      )
    );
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

      await reactivateFutureReminders(organizationId, today, now);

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

      // Limpia también las filas previas excluidas por plataforma antes de
      // seleccionar otro recordatorio para enviar.
      await skipExcludedReminders(organizationId, now);

      const due = await db
        .select()
        .from(schema.saleReminder)
        .where(
          and(
            tenantScope(eq(schema.saleReminder.status, "pending")),
            tenantScope(notInArray(schema.saleReminder.subscriptionId, [...SALE_REMINDER_EXCLUDED_SUBSCRIPTION_IDS])),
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
