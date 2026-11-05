import { eq, lte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { AWAY_MESSAGE, canSendAway } from "@/lib/away-mode";
import { getAwaySettings } from "./settings";
import { awayContext, humanRepliedAfter } from "./repository";
import { sendText, SendError } from "@/server/inbox/send";
import { isWhatsappWebAutomationPaused } from "@/server/whatsapp-web/suspension";

type Job = typeof schema.awayReply.$inferSelect;
type Runtime = { busy: boolean; timer: ReturnType<typeof setInterval> | null; wake: ReturnType<typeof setTimeout> | null };
const globalWorker = globalThis as typeof globalThis & { __strbxAwayWorker?: Runtime };
const state = () => (globalWorker.__strbxAwayWorker ??= { busy: false, timer: null, wake: null });
async function finish(job: Job, patch: Partial<Job>) {
  await getDb().update(schema.awayReply).set({ ...patch, leaseUntil: null, updatedAt: new Date() })
    .where(scoped(schema.awayReply.organizationId, job.organizationId, eq(schema.awayReply.id, job.id), eq(schema.awayReply.status, "sending")));
}

export async function deliverAwayReply(job: Job): Promise<void> {
  try {
    const [settings, context] = await Promise.all([
      getAwaySettings(job.organizationId), awayContext(job.organizationId, job.conversationId, job.inboundMessageId),
    ]);
    if (settings.activationId !== job.activationId || !canSendAway(settings, context) ||
      context?.lineId !== job.sourceWhatsappWebAccountId || isWhatsappWebAutomationPaused(job.sourceWhatsappWebAccountId) ||
      await humanRepliedAfter(job.organizationId, job.conversationId, job.inboundMessageId)) {
      await finish(job, { status: "skipped" }); return;
    }
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const sent = await Promise.race([
      sendText({ organizationId: job.organizationId, conversationId: job.conversationId,
        text: AWAY_MESSAGE, aiGenerated: true, origin: "template", awayActivationId: job.activationId,
        expectedWhatsappWebAccountId: job.sourceWhatsappWebAccountId ?? undefined }),
      new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error("away_timeout")), 45_000); timeout.unref?.(); }),
    ]).finally(() => { if (timeout) clearTimeout(timeout); });
    await finish(job, { status: "sent", outgoingMessageId: sent.messageId });
  } catch (error) {
    const retry = error instanceof SendError && ["not_connected", "reconnect_required"].includes(error.code) && job.attempts < 5;
    await finish(job, retry ? { status: "pending", nextAttemptAt: new Date(Date.now() + 15_000) } : { status: "needs_review" });
  }
}

export async function runAwayReplies(): Promise<void> {
  const worker = state(); if (worker.busy) return; worker.busy = true;
  try {
    const db = getDb(); const now = new Date();
    // Enumera configuraciones activas, no el historial completo de avisos.
    const tenants = await db.select({ organizationId: schema.awaySetting.organizationId }).from(schema.awaySetting)
      .where(eq(schema.awaySetting.enabled, true)).limit(500);
    for (const { organizationId } of tenants) {
      await db.update(schema.awayReply).set({ status: "needs_review", leaseUntil: null, updatedAt: now })
        .where(scoped(schema.awayReply.organizationId, organizationId, eq(schema.awayReply.status, "sending"), lte(schema.awayReply.leaseUntil, now)));
      const jobs = await db.select().from(schema.awayReply).where(scoped(schema.awayReply.organizationId, organizationId,
        eq(schema.awayReply.status, "pending"), lte(schema.awayReply.nextAttemptAt, now))).limit(10);
      for (const job of jobs) {
        const [claim] = await db.update(schema.awayReply).set({ status: "sending", attempts: sql`${schema.awayReply.attempts} + 1`, leaseUntil: new Date(Date.now() + 90_000), updatedAt: now })
          .where(scoped(schema.awayReply.organizationId, organizationId, eq(schema.awayReply.id, job.id), eq(schema.awayReply.status, "pending")));
        if (claim.affectedRows === 1) await deliverAwayReply({ ...job, status: "sending", attempts: job.attempts + 1 });
      }
    }
  } catch { console.error("[away] no se pudo revisar la entrega de avisos"); }
  finally { worker.busy = false; }
}

export function startAwayWorker(): void {
  const worker = state(); if (worker.timer) return;
  worker.timer = setInterval(() => void runAwayReplies(), 5_000); worker.timer.unref?.();
  void runAwayReplies();
}
export function wakeAwayWorker(): void {
  startAwayWorker(); const worker = state(); if (worker.wake) return;
  worker.wake = setTimeout(() => { worker.wake = null; void runAwayReplies(); }, 100); worker.wake.unref?.();
}
