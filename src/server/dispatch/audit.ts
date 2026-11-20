import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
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
