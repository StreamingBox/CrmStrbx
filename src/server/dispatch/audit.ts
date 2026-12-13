import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { getAwaySettings } from "@/server/away/settings";
import { leerConfigDespacho } from "@/server/brains/config";
import { isWhatsappWebAutomationPaused } from "@/server/whatsapp-web/suspension";
import { destinoPermitidoParaAutoRespuesta } from "./phone-allowlist";
import { publish } from "@/server/events/bus";

/** Solo metadatos: nunca texto, credenciales, números o cuerpos del modelo. */
export async function auditAutomation(organizationId: string, reason: string, conversationId?: string, actorId?: string, messageId?: string) {
  try {
    await getDb().insert(schema.automationEvent).values({ id: newId("automationEvent"), organizationId,
      conversationId: conversationId ?? null, actorId: actorId ?? null, reason, kind: actorId ? "control" : "turn", messageId: messageId ?? null,
    });
  } catch { console.error("[automation] No se pudo registrar el evento"); }
}

export async function automationToken(organizationId: string, conversationId: string) {
  const [row] = await getDb().select({ version: schema.conversation.aiControlVersion,
    count: sql<number>`(SELECT COUNT(*) FROM message m WHERE m.organization_id=${organizationId} AND m.conversation_id=${conversationId})`,
  }).from(schema.conversation).where(and(eq(schema.conversation.organizationId, organizationId), eq(schema.conversation.id, conversationId))).limit(1);
  return row ? `${row.version}:${Number(row.count)}` : null;
}

export async function takeHumanControl(organizationId: string, conversationId: string, actorId?: string) {
  await getDb().update(schema.conversation).set({ aiEnabled: false,
    aiControlVersion: sql`${schema.conversation.aiControlVersion}+1`,
    handoffAt: sql`coalesce(${schema.conversation.handoffAt},CURRENT_TIMESTAMP)`,
    handoffReason: sql`coalesce(${schema.conversation.handoffReason},'manual_reply')`, updatedAt: new Date(),
  }).where(and(eq(schema.conversation.organizationId, organizationId), eq(schema.conversation.id, conversationId)));
  await auditAutomation(organizationId, "human_reply", conversationId, actorId);
  publish(organizationId, { type: "conversation.updated", data: { conversation: { id: conversationId } } });
}

/**
 * Una respuesta humana deja el turno actual en pausa, pero no debe obligar al
 * operador a reactivar el chat cuando el cliente vuelve con otra pregunta.
 * Solo se reanuda el motivo `manual_reply`; soporte y demás handoffs conservan
 * su control. Una pausa explícita posterior del operador siempre prevalece.
 */
export async function resumeForEligibleInbound(
  organizationId: string,
  conversationId: string,
  inboundMessageId: string,
): Promise<boolean> {
  const db = getDb();
  const [conversation] = await db.select({
    aiEnabled: schema.conversation.aiEnabled,
    aiControlVersion: schema.conversation.aiControlVersion,
    handoffAt: schema.conversation.handoffAt,
    handoffReason: schema.conversation.handoffReason,
    contactId: schema.conversation.contactId,
    whatsappWebAccountId: schema.conversation.whatsappWebAccountId,
  }).from(schema.conversation).where(scoped(
    schema.conversation.organizationId,
    organizationId,
    eq(schema.conversation.id, conversationId),
  )).limit(1);

  if (!conversation || conversation.aiEnabled
    || isWhatsappWebAutomationPaused(conversation.whatsappWebAccountId)) return false;

  const manualReplyHandoff = Boolean(conversation.handoffAt)
    && conversation.handoffReason === "manual_reply";
  const legacyManualPause = !conversation.handoffAt
    && conversation.handoffReason === null;
  if (!manualReplyHandoff && !legacyManualPause) return false;

  const [lastControl] = await db.select({ reason: schema.automationEvent.reason })
    .from(schema.automationEvent)
    .where(scoped(
      schema.automationEvent.organizationId,
      organizationId,
      eq(schema.automationEvent.conversationId, conversationId),
      or(
        eq(schema.automationEvent.reason, "human_reply"),
        and(
          eq(schema.automationEvent.kind, "control"),
          inArray(schema.automationEvent.reason, ["paused", "resumed"]),
        ),
      ),
    ))
    .orderBy(desc(schema.automationEvent.createdAt), desc(schema.automationEvent.id))
    .limit(1);

  // Una respuesta manual permite retomar con el siguiente mensaje, excepto si
  // luego hubo una pausa explícita. Un chat apagado por el modo manual antiguo
  // también puede recuperarse, salvo que el último control haya sido «pausar».
  if (manualReplyHandoff && lastControl?.reason !== "human_reply") return false;
  if (legacyManualPause && lastControl?.reason === "paused") return false;

  const expectedHandoffState = manualReplyHandoff
    ? [
      eq(schema.conversation.handoffReason, "manual_reply"),
      isNotNull(schema.conversation.handoffAt),
    ]
    : [
      isNull(schema.conversation.handoffReason),
      isNull(schema.conversation.handoffAt),
    ];
  const [updated] = await db.update(schema.conversation).set({
    aiEnabled: true,
    aiControlVersion: sql`${schema.conversation.aiControlVersion}+1`,
    handoffAt: null,
    handoffReason: null,
    updatedAt: new Date(),
  }).where(scoped(
    schema.conversation.organizationId,
    organizationId,
    eq(schema.conversation.id, conversationId),
    eq(schema.conversation.aiEnabled, false),
    eq(schema.conversation.aiControlVersion, conversation.aiControlVersion),
    ...expectedHandoffState,
    sql`not exists (
      select 1 from contact c
      where c.id = ${conversation.contactId}
        and c.organization_id = ${organizationId}
        and (c.ai_paused = true or c.is_group = true or c.is_system = true
          or c.is_reseller = true or c.exclude_from_google_sync = true)
    )`,
  ));

  if (updated.affectedRows !== 1) return false;
  await auditAutomation(organizationId, "inbound_auto_resumed", conversationId, undefined, inboundMessageId);
  publish(organizationId, { type: "conversation.updated", data: { conversation: { id: conversationId } } });
  return true;
}

export async function automationState(organizationId: string, conversationId: string, options?: { netflixGuide: boolean }) {
  const [row] = await getDb().select({ conversation: schema.conversation, contact: schema.contact }).from(schema.conversation)
    .innerJoin(schema.contact, and(eq(schema.contact.id, schema.conversation.contactId), eq(schema.contact.organizationId, organizationId)))
    .where(and(eq(schema.conversation.organizationId, organizationId), eq(schema.conversation.id, conversationId))).limit(1);
  if (!row) return null;
  const c = row.conversation, ct = row.contact;
  let reason: string | null = null;
  if (ct.isGroup || c.isTest) reason = "group";
  else if (ct.isSystem || ct.isReseller || ct.excludeFromGoogleSync || ct.aiPaused) reason = "excluded";
  else if (isWhatsappWebAutomationPaused(c.whatsappWebAccountId)) reason = "line_paused";
  else if (c.handoffAt && !options?.netflixGuide) reason = "handoff";
  else if (!c.aiEnabled && !options?.netflixGuide) reason = "chat_paused";
  if (!reason) {
    const [profile] = await getDb().select({ enabled: schema.agentProfile.enabled }).from(schema.agentProfile).where(eq(schema.agentProfile.organizationId, organizationId)).limit(1);
    const away = await getAwaySettings(organizationId);
    if (!profile?.enabled) reason = "agent_disabled";
    else if (!leerConfigDespacho().active) reason = "brain_unavailable";
    else if (away.enabled) reason = "away";
    else if (away.resumedAt && (!c.lastInboundAt || c.lastInboundAt <= away.resumedAt) && (!c.aiResumedAt || c.aiResumedAt <= away.resumedAt)) reason = "before_return";
    else if (!destinoPermitidoParaAutoRespuesta({ ...ct, channel: c.channel })) reason = "outside_allowlist";
  }
  return { ...row, reason };
}
