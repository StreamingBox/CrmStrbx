import { eq, lte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { canSendMarketplaceGreeting } from "@/lib/marketplace-greeting";
import { SendError, sendText } from "@/server/inbox/send";
import { usesWhatsappWeb } from "@/server/whatsapp/transport";
import { marketplaceGreetingEnabled, marketplaceGreetingText } from "./settings";
import { greetingContext } from "./repository";
import { isWhatsappWebAutomationPaused, whatsappAutomationPauseMessage } from "@/server/whatsapp-web/suspension";
import { getAwaySettings } from "@/server/away/settings";
import { anteponerSaludoComercial, saludoDesactualizado } from "@/lib/commercial-greeting";

type Job = typeof schema.marketplaceGreeting.$inferSelect;
type State = { busy: boolean; again: boolean; timer: ReturnType<typeof setInterval> | null; wake: ReturnType<typeof setTimeout> | null };
const runtime = globalThis as typeof globalThis & { __strbxMarketplaceGreetingWorker?: State };
const state = () => (runtime.__strbxMarketplaceGreetingWorker ??= { busy: false, again: false, timer: null, wake: null });

async function finish(job: Job, patch: Partial<Job>) {
  await getDb().update(schema.marketplaceGreeting).set({ ...patch, leaseUntil: null, updatedAt: new Date() })
    .where(scoped(schema.marketplaceGreeting.organizationId, job.organizationId,
      eq(schema.marketplaceGreeting.conversationId, job.conversationId), eq(schema.marketplaceGreeting.status, "sending")));
}

/** Una entrega incierta pasa a revisión: no se repite un saludo posiblemente enviado. */
export async function deliverMarketplaceGreeting(job: Job): Promise<void> {
  try {
    if ((await getAwaySettings(job.organizationId)).enabled) {
      await finish(job, { status: "skipped", lastError: "El negocio activó No disponible" }); return;
    }
    if (isWhatsappWebAutomationPaused(job.sourceWhatsappWebAccountId)) {
      await finish(job, { status: "skipped", lastError: whatsappAutomationPauseMessage(job.sourceWhatsappWebAccountId) });
      return;
    }
    const context = await greetingContext(job.organizationId, job.conversationId);
    if (context && context.lineId !== job.sourceWhatsappWebAccountId) {
      await finish(job, { status: "needs_review", lastError: "Cambió la línea original de WhatsApp" });
      return;
    }
    if (!marketplaceGreetingEnabled() || !usesWhatsappWeb() || !canSendMarketplaceGreeting(context, job.inboundMessageId)) {
      await finish(job, { status: "skipped", lastError: "El chat ya fue atendido, está en pausa o no es una consulta inicial vigente" });
      return;
    }
    const text = await marketplaceGreetingText(job.organizationId);
    if (!text) {
      await finish(job, { status: "needs_review", lastError: "Falta configurar el saludo o la respuesta rápida /saludo" });
      return;
    }
    const latest = await greetingContext(job.organizationId, job.conversationId);
    if (saludoDesactualizado(text, [latest?.latestInboundText ?? null])) {
      await finish(job, { status: "skipped", lastError: "El cliente ya indicó la plataforma; continúa su turno comercial" });
      return;
    }
    if (!canSendMarketplaceGreeting(latest, job.inboundMessageId) || latest?.lineId !== job.sourceWhatsappWebAccountId) {
      await finish(job, { status: "skipped", lastError: "El chat cambió antes de enviar el saludo" });
      return;
    }
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const result = await Promise.race([
      sendText({ organizationId: job.organizationId, conversationId: job.conversationId,
        // El protocolo del despachador distingue bot de persona con aiGenerated;
        // origin=template conserva que este texto es guardado, sin generación LLM.
        text: anteponerSaludoComercial(text), aiGenerated: true, origin: "template", expectedWhatsappWebAccountId: job.sourceWhatsappWebAccountId }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("greeting_timeout")), 45_000);
        timeout.unref?.();
      }),
    ]).finally(() => { if (timeout) clearTimeout(timeout); });
    await finish(job, { status: "sent", outgoingMessageId: result.messageId, lastError: null });
  } catch (error) {
    const retry = error instanceof SendError && !error.messageId &&
      (error.code === "not_connected" || error.code === "reconnect_required") && job.attempts < 12;
    await finish(job, retry
      ? { status: "pending", nextAttemptAt: new Date(Date.now() + 15_000), lastError: "La línea original está desconectada; se reintentará sin cambiar de número" }
      : { status: "needs_review", lastError: "El envío no se confirmó; revisa la conversación antes de reenviar" });
  }
}

export async function runMarketplaceGreetings(): Promise<void> {
  const worker = state();
  if (!marketplaceGreetingEnabled() || !usesWhatsappWeb()) return;
  if (worker.busy) { worker.again = true; return; }
  worker.busy = true;
  try {
    const db = getDb();
    const now = new Date();
    // El barrido global enumera organizaciones; los trabajos siempre se leen con scoped().
    const tenants = await db.select({ organizationId: schema.marketplaceGreeting.organizationId })
      .from(schema.marketplaceGreeting).groupBy(schema.marketplaceGreeting.organizationId).limit(500);
    for (const { organizationId } of tenants) {
      await db.update(schema.marketplaceGreeting).set({ status: "needs_review", leaseUntil: null,
        lastError: "El servidor se reinició durante el envío; revisa el chat antes de reenviar", updatedAt: now })
        .where(scoped(schema.marketplaceGreeting.organizationId, organizationId,
          eq(schema.marketplaceGreeting.status, "sending"), lte(schema.marketplaceGreeting.leaseUntil, now)));
      const jobs = await db.select().from(schema.marketplaceGreeting).where(scoped(
        schema.marketplaceGreeting.organizationId, organizationId, eq(schema.marketplaceGreeting.status, "pending"),
        lte(schema.marketplaceGreeting.nextAttemptAt, now))).limit(20);
      for (const job of jobs) {
        const [claimed] = await db.update(schema.marketplaceGreeting).set({ status: "sending",
          attempts: sql`${schema.marketplaceGreeting.attempts} + 1`, leaseUntil: new Date(Date.now() + 120_000), updatedAt: now })
          .where(scoped(schema.marketplaceGreeting.organizationId, organizationId,
            eq(schema.marketplaceGreeting.conversationId, job.conversationId), eq(schema.marketplaceGreeting.status, "pending"),
            lte(schema.marketplaceGreeting.nextAttemptAt, now)));
        if (claimed.affectedRows !== 1) continue;
        await deliverMarketplaceGreeting({ ...job, status: "sending", attempts: job.attempts + 1 });
      }
    }
  } catch {
    console.error("[marketplace-greeting] no se pudo completar la revisión de saludos");
  } finally {
    worker.busy = false;
    if (worker.again) { worker.again = false; wakeMarketplaceGreetingWorker(); }
  }
}

export function startMarketplaceGreetingWorker(): void {
  const worker = state();
  if (!marketplaceGreetingEnabled() || !usesWhatsappWeb() || worker.timer) return;
  worker.timer = setInterval(() => void runMarketplaceGreetings(), 10_000);
  worker.timer.unref?.();
  console.log("[boot] saludo inicial de Marketplace activo");
  void runMarketplaceGreetings();
}

export function wakeMarketplaceGreetingWorker(): void {
  startMarketplaceGreetingWorker();
  const worker = state();
  if (worker.wake) return;
  worker.wake = setTimeout(() => { worker.wake = null; void runMarketplaceGreetings(); }, 750);
  worker.wake.unref?.();
}
