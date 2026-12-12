import { and, desc, eq, gt, inArray, lte, ne, or } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { auditAutomation, automationState } from "@/server/dispatch/audit";
import { encolarDespacho, pasarAHumano } from "@/server/dispatch/outbox";
import type { FilaDespacho } from "@/server/dispatch/outbox";
import { conversationWindowPolicy } from "@/server/inbox/window-policy";
import { hayReintentoEnCurso, isClosingAcknowledgement, RESPONSE_WATCHDOG_DELAY_MS, watchdogAction } from "@/server/dispatch/policy";

const WATCHDOG_LEASE_MS = 60_000;
const CANDIDATOS_POR_TANDA = 20;

/** Una pasada acotada; reanuda tras reinicios porque la hora de revisión vive en MariaDB. */
export async function revisarTurnosSinRespuesta(ahora = new Date()): Promise<number> {
  const db = getDb();
  const candidatos = await db.select().from(schema.dispatch).where(and(
    eq(schema.dispatch.status, "entregado"),
    eq(schema.dispatch.watchdogState, "waiting"),
    lte(schema.dispatch.watchdogDueAt, ahora),
  )).orderBy(schema.dispatch.watchdogDueAt).limit(CANDIDATOS_POR_TANDA);

  let revisados = 0;
  for (const candidate of candidatos) {
    if (!candidate.watchdogDueAt) continue;
    const [claim] = await db.update(schema.dispatch).set({
      watchdogDueAt: new Date(ahora.getTime() + WATCHDOG_LEASE_MS),
    }).where(and(
      eq(schema.dispatch.id, candidate.id),
      eq(schema.dispatch.organizationId, candidate.organizationId),
      eq(schema.dispatch.status, "entregado"),
      eq(schema.dispatch.watchdogState, "waiting"),
      lte(schema.dispatch.watchdogDueAt, ahora),
    ));
    if (claim.affectedRows !== 1) continue;
    revisados++;
    await revisarUno(candidate, ahora);
  }
  return revisados;
}

async function revisarUno(fila: FilaDespacho, ahora: Date): Promise<void> {
  const db = getDb();
  const rootId = fila.watchdogRootId ?? fila.id;
  const state = await automationState(fila.organizationId, fila.conversationId);
  const ids = fila.watchdogMessageIds ?? [];
  const [ultimoEntrante] = await db.select({ id: schema.message.id, type: schema.message.type, text: schema.message.text })
    .from(schema.message).where(and(
      eq(schema.message.organizationId, fila.organizationId),
      eq(schema.message.conversationId, fila.conversationId),
      eq(schema.message.direction, "in"),
      ne(schema.message.status, "failed"),
    )).orderBy(desc(schema.message.createdAt), desc(schema.message.id)).limit(1);

  const vivos = await db.select({ id: schema.dispatch.id, watchdogRootId: schema.dispatch.watchdogRootId }).from(schema.dispatch).where(and(
    eq(schema.dispatch.organizationId, fila.organizationId),
    eq(schema.dispatch.conversationId, fila.conversationId),
    inArray(schema.dispatch.status, ["pendiente", "en_vuelo"]),
    ne(schema.dispatch.id, fila.id),
  )).limit(1);

  const respuestas = await db.select({ id: schema.message.id }).from(schema.message).where(and(
    eq(schema.message.organizationId, fila.organizationId),
    eq(schema.message.conversationId, fila.conversationId),
    eq(schema.message.direction, "out"),
    eq(schema.message.aiGenerated, true),
    inArray(schema.message.status, ["sent", "delivered", "read"]),
    inArray(schema.message.dispatchId, db.select({ id: schema.dispatch.id }).from(schema.dispatch).where(and(
      eq(schema.dispatch.organizationId, fila.organizationId),
      eq(schema.dispatch.watchdogRootId, rootId),
    ))),
  )).limit(1);

  const [respuestaAnterior] = await db.select({ text: schema.message.text }).from(schema.message).where(and(
    eq(schema.message.organizationId, fila.organizationId),
    eq(schema.message.conversationId, fila.conversationId),
    eq(schema.message.direction, "out"),
    eq(schema.message.aiGenerated, true),
    lte(schema.message.createdAt, fila.firstMessageAt),
    or(eq(schema.message.status, "sent"), eq(schema.message.status, "delivered"), eq(schema.message.status, "read")),
  )).orderBy(desc(schema.message.createdAt), desc(schema.message.id)).limit(1);

  const humanoRespondio = await db.select({ id: schema.message.id }).from(schema.message).where(and(
    eq(schema.message.organizationId, fila.organizationId),
    eq(schema.message.conversationId, fila.conversationId),
    eq(schema.message.direction, "out"),
    eq(schema.message.aiGenerated, false),
    inArray(schema.message.origin, ["operator", "manual"]),
    gt(schema.message.createdAt, fila.lastMessageAt),
    ne(schema.message.status, "failed"),
  )).limit(1);

  const window = state
    ? conversationWindowPolicy(state.conversation.channel, state.conversation.lastInboundAt)
    : null;
  const action = watchdogAction({
    hasCorrelatedResponse: respuestas.length > 0,
    hasHumanControl: !state || Boolean(state.reason) || humanoRespondio.length > 0,
    hasNewerInbound: !ultimoEntrante || !ids.includes(ultimoEntrante.id),
    hasNewerDispatch: vivos.some((dispatch) => dispatch.watchdogRootId !== rootId),
    isClosingAcknowledgement: Boolean(ultimoEntrante && isClosingAcknowledgement(
      ultimoEntrante,
      (respuestaAnterior?.text ?? "").includes("?") || (respuestaAnterior?.text ?? "").includes("¿"),
    )),
    retryCount: fila.watchdogRetryCount,
  });

  if (action === "responded") {
    await finalizarWatchdog(fila, "responded");
    return;
  }
  if (action === "cancelled") {
    await finalizarWatchdog(fila, "cancelled");
    return;
  }
  if (hayReintentoEnCurso(rootId, vivos)) {
    await db.update(schema.dispatch).set({ watchdogDueAt: new Date(ahora.getTime() + WATCHDOG_LEASE_MS) })
      .where(and(
        eq(schema.dispatch.id, fila.id),
        eq(schema.dispatch.organizationId, fila.organizationId),
        eq(schema.dispatch.status, "entregado"),
        eq(schema.dispatch.watchdogState, "waiting"),
      ));
    return;
  }

  // Una ventana ya cerrada no se puede contestar con texto libre. Se deja el
  // chat para el dueño con el mismo motivo visible que en los otros envíos.
  if (window && !window.open) {
    await finalizarWatchdog(fila, "handed_off");
    await pasarAHumano(fila.organizationId, fila.conversationId, "ventana");
    await auditAutomation(fila.organizationId, "watchdog_handoff", fila.conversationId);
    return;
  }

  if (action === "handoff") {
    await finalizarWatchdog(fila, "handed_off");
    await pasarAHumano(fila.organizationId, fila.conversationId, "sin_respuesta");
    await auditAutomation(fila.organizationId, "watchdog_handoff", fila.conversationId);
    return;
  }

  const reintento = fila.watchdogRetryCount + 1;
  const dispatchId = `${rootId}:retry:${reintento}`;
  try {
    const queued = await encolarDespacho({
      organizationId: fila.organizationId,
      conversationId: fila.conversationId,
      messageIds: ids,
      inmediato: true,
      dispatchId,
      watchdogRootId: rootId,
      watchdogRetryCount: reintento,
      ahora,
    });
    if (queued.id !== dispatchId) {
      await finalizarWatchdog(fila, "cancelled");
      return;
    }
    await db.update(schema.dispatch).set({
      watchdogRetryCount: reintento,
      watchdogDueAt: new Date(ahora.getTime() + RESPONSE_WATCHDOG_DELAY_MS),
    }).where(and(
      eq(schema.dispatch.id, fila.id),
      eq(schema.dispatch.organizationId, fila.organizationId),
      eq(schema.dispatch.status, "entregado"),
      eq(schema.dispatch.watchdogState, "waiting"),
    ));
    await auditAutomation(fila.organizationId, "watchdog_retry", fila.conversationId, undefined, ids.at(-1));
  } catch {
    // El claim expira en un minuto; un fallo del CRM no consume un reintento.
    await db.update(schema.dispatch).set({ watchdogDueAt: new Date(ahora.getTime() + WATCHDOG_LEASE_MS) })
      .where(and(eq(schema.dispatch.id, fila.id), eq(schema.dispatch.organizationId, fila.organizationId)));
  }
}

async function finalizarWatchdog(fila: FilaDespacho, watchdogState: "responded" | "handed_off" | "cancelled") {
  await getDb().update(schema.dispatch).set({ watchdogState, watchdogDueAt: null }).where(and(
    eq(schema.dispatch.id, fila.id),
    eq(schema.dispatch.organizationId, fila.organizationId),
    eq(schema.dispatch.status, "entregado"),
    eq(schema.dispatch.watchdogState, "waiting"),
  ));
}
