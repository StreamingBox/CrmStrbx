import { and, desc, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { apiError, parseBody } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { getStreamingBoxCodeAutomation, requestNetflixCode, StreamingBoxCodeAutomationError } from "@/server/streaming-box-codes/automation";
import { awayBlocksCommercial } from "@/server/away/settings";
import { auditAutomation, automationToken } from "@/server/dispatch/audit";
import { destinoPermitidoParaAutoRespuesta } from "@/server/dispatch/phone-allowlist";
import { isWhatsappWebAutomationPaused } from "@/server/whatsapp-web/suspension";
import { sendText, SendError } from "@/server/inbox/send";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  conversationId: z.string().min(1).max(191),
  platform: z.literal("netflix"),
}).strict();

function bogotaDate(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function normalize(value: string | null | undefined): string {
  return (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-CO");
}

function failure(error: unknown): Response {
  if (!(error instanceof StreamingBoxCodeAutomationError)) throw error;
  const status = error.code === "provider_unavailable" ? 503 : 409;
  const message = error.code === "provider_unavailable"
    ? "No se pudo consultar el proveedor; la solicitud no se repetirá automáticamente."
    : error.code === "not_configured"
      ? "La automatización de códigos no está conectada."
      : error.code === "invalid_admin"
        ? "La conexión administradora de Streaming Box requiere revisión."
        : "No se obtuvo un código válido. La conversación requiere revisión.";
  return apiError(status, error.code, message);
}

/**
 * Solo consulta Netflix cuando el último mensaje individual dice «código».
 * El OTP se guarda como mensaje normal de WhatsApp; no se devuelve en esta API
 * y el contexto del agente oculta sus dígitos antes de compartirlos.
 */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;

  const db = getDb();
  const [row] = await db.select({
    conversation: schema.conversation,
    contact: schema.contact,
    inboundId: schema.message.id,
    inboundText: schema.message.text,
  }).from(schema.conversation)
    .innerJoin(schema.contact, and(
      eq(schema.contact.id, schema.conversation.contactId),
      eq(schema.contact.organizationId, organizationId),
    ))
    .innerJoin(schema.message, and(
      eq(schema.message.conversationId, schema.conversation.id),
      eq(schema.message.organizationId, organizationId),
      eq(schema.message.direction, "in"),
    ))
    .where(and(
      eq(schema.conversation.organizationId, organizationId),
      eq(schema.conversation.id, body.data.conversationId),
    ))
    .orderBy(desc(schema.message.createdAt), desc(schema.message.id))
    .limit(1);

  if (!row) return apiError(404, "not_found", "Conversación no encontrada");
  const { conversation, contact } = row;
  const [latestMessage] = await db.select({ id: schema.message.id, direction: schema.message.direction })
    .from(schema.message)
    .where(and(
      eq(schema.message.organizationId, organizationId),
      eq(schema.message.conversationId, conversation.id),
    ))
    .orderBy(desc(schema.message.createdAt), desc(schema.message.id))
    .limit(1);
  if (latestMessage?.id !== row.inboundId || latestMessage.direction !== "in") {
    return apiError(409, "message_not_latest", "La solicitud ya no corresponde al mensaje más reciente del chat.");
  }
  if (!row.inboundId || normalize(row.inboundText).replace(/[.!¡¿?]/g, "").trim() !== "codigo") {
    return apiError(409, "code_keyword_required", "Solo se activa cuando el último mensaje del cliente es la palabra CÓDIGO.");
  }
  const [lastOutbound] = await db.select({ text: schema.message.text })
    .from(schema.message)
    .where(and(
      eq(schema.message.organizationId, organizationId),
      eq(schema.message.conversationId, conversation.id),
      eq(schema.message.direction, "out"),
    ))
    .orderBy(desc(schema.message.createdAt), desc(schema.message.id))
    .limit(1);
  const priorCodePrompt = normalize(lastOutbound?.text);
  if (!priorCodePrompt.includes("codigo") || !/\b(?:palabra|escribe|envia|manda|informa)\b/.test(priorCodePrompt)) {
    return apiError(409, "code_prompt_missing", "No hay una instrucción previa de esta conversación para solicitar el código.");
  }
  if (conversation.channel !== "whatsapp" || contact.isGroup || contact.isSystem || contact.isReseller || contact.aiPaused || conversation.isTest) {
    return apiError(409, "conversation_not_eligible", "La conversación no cumple las condiciones de automatización.");
  }
  if (!conversation.aiEnabled || conversation.handoffAt) {
    return apiError(409, "ai_paused", "La conversación está reservada para atención humana.");
  }
  if (await awayBlocksCommercial(organizationId, conversation.lastInboundAt, conversation.aiResumedAt)) {
    return apiError(409, "ai_paused", "La atención automática está pausada.");
  }
  if (isWhatsappWebAutomationPaused(conversation.whatsappWebAccountId) || !destinoPermitidoParaAutoRespuesta({
    channel: conversation.channel,
    phone: contact.phone,
    waIdentity: contact.waIdentity,
    isGroup: contact.isGroup,
  })) {
    return apiError(409, "automation_paused", "La línea o el contacto no está habilitado para automatización.");
  }
  const [agent] = await db.select({ enabled: schema.agentProfile.enabled })
    .from(schema.agentProfile)
    .where(eq(schema.agentProfile.organizationId, organizationId))
    .limit(1);
  if (!agent?.enabled || !(await getStreamingBoxCodeAutomation(organizationId)).enabled) {
    return apiError(409, "automation_disabled", "La automatización de códigos está apagada.");
  }

  const today = bogotaDate();
  const linkedSubscriptions = await db.select({
    id: schema.saleReminder.subscriptionId,
    orderId: schema.saleReminder.orderId,
    platform: schema.saleReminder.platformName,
  }).from(schema.saleReminder).where(and(
    eq(schema.saleReminder.organizationId, organizationId),
    eq(schema.saleReminder.conversationId, conversation.id),
    gte(schema.saleReminder.expiresOn, today),
  )).limit(50);
  const netflixSubscriptions = linkedSubscriptions.filter((item) => normalize(item.platform).includes("netflix"));
  if (netflixSubscriptions.length !== 1) {
    return apiError(409, "subscription_ambiguous", "No hay una única suscripción Netflix vigente asociada a este chat.");
  }
  const subscriptionId = netflixSubscriptions[0]!.id;
  const orderId = netflixSubscriptions[0]!.orderId;

  const requestId = newId("streamingBoxCodeRequest");
  const now = new Date();
  const cooldownBefore = new Date(now.getTime() - 30 * 24 * 60 * 60_000);
  const cooldownTable = schema.streamingBoxCodeOrderCooldown;
  try {
    // Un pedido comparte el bloqueo entre suscripciones, chats y líneas.
    // El índice único también serializa intentos simultáneos antes del proveedor.
    const withinCooldown = sql`${cooldownTable.requestedAt} > ${cooldownBefore}`;
    await db.insert(cooldownTable).values({
      id: newId("streamingBoxCodeOrderCooldown"),
      organizationId,
      orderId,
      requestId,
      requestedAt: now,
      createdAt: now,
      updatedAt: now,
    }).onDuplicateKeyUpdate({ set: {
      requestId: sql`IF(${withinCooldown}, ${cooldownTable.requestId}, ${requestId})`,
      requestedAt: sql`IF(${withinCooldown}, ${cooldownTable.requestedAt}, ${now})`,
      updatedAt: sql`IF(${withinCooldown}, ${cooldownTable.updatedAt}, ${now})`,
    } });
    const [claim] = await db.select({ requestId: cooldownTable.requestId })
      .from(cooldownTable)
      .where(and(
        eq(cooldownTable.organizationId, organizationId),
        eq(cooldownTable.orderId, orderId),
      )).limit(1);
    if (claim?.requestId !== requestId) {
      return apiError(409, "code_cooldown", "Ya se solicitó un código para este pedido durante los últimos 30 días.");
    }

    await db.insert(schema.streamingBoxCodeRequest).values({
      id: requestId,
      organizationId,
      conversationId: conversation.id,
      inboundMessageId: row.inboundId,
      subscriptionId,
      status: "requesting",
      createdAt: now,
      updatedAt: now,
    });
  } catch {
    // El mensaje pudo disparar dos turnos simultáneos. El registro único por
    // mensaje impide volver a consultar el proveedor.
    return apiError(409, "duplicate_code_request", "Este mensaje ya inició una consulta de código.");
  }

  const contextToken = await automationToken(organizationId, conversation.id);
  let code: string;
  try {
    code = await requestNetflixCode(organizationId, subscriptionId);
  } catch (error) {
    await db.update(schema.streamingBoxCodeRequest).set({ status: "failed", updatedAt: new Date() })
      .where(eq(schema.streamingBoxCodeRequest.id, requestId));
    return failure(error);
  }

  try {
    const sent = await sendText({
      conversationId: conversation.id,
      organizationId,
      text: `Tu código de acceso de Netflix es: ${code}`,
      aiGenerated: true,
      contextToken: contextToken ?? undefined,
    });
    await db.update(schema.streamingBoxCodeRequest).set({ status: "sent", messageId: sent.messageId, updatedAt: new Date() })
      .where(eq(schema.streamingBoxCodeRequest.id, requestId));
    await auditAutomation(organizationId, "sent", conversation.id, undefined, sent.messageId);
    return Response.json({ ok: true, sent: true, platform: "Netflix" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await db.update(schema.streamingBoxCodeRequest).set({ status: "failed", updatedAt: new Date() })
      .where(eq(schema.streamingBoxCodeRequest.id, requestId));
    if (error instanceof SendError) return apiError(409, error.code, "No se pudo entregar el código. La conversación requiere revisión.");
    throw error;
  } finally {
    code = "";
  }
}
