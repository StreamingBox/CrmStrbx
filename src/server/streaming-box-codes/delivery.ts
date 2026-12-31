import { createHash } from "node:crypto";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { apiError } from "@/lib/api";
import { getStreamingBoxCodeAutomation, requestNetflixCode, StreamingBoxCodeAutomationError } from "./automation";
import { auditAutomation, automationState, automationToken } from "@/server/dispatch/audit";
import { sendText, SendError } from "@/server/inbox/send";
import { isWhatsappWebAutomationPaused } from "@/server/whatsapp-web/suspension";
import { publish } from "@/server/events/bus";

const GUIDE_TTL_MS = 30 * 60_000;
const COOLDOWN_MS = 30 * 24 * 60 * 60_000;

export function isNetflixTemporaryGuide(text: string | null | undefined) {
  const normalized = normalize(text);
  return [
    "sigue estos pasos en tu tv para solucionarlo",
    "dar clic en",
    "esta es mi cuenta",
    "estoy de viaje",
    "enviar email",
    "informar al chat cuando solicites el codigo",
    "enviando la palabra",
  ].every((part) => normalized.includes(part)) && normalized.includes("codigo");
}

export function isNetflixCodeKeyword(text: string | null | undefined) {
  return /^\s*c[oó]digo[.!¡¿?]*\s*$/iu.test(text ?? "");
}

/**
 * La guía vigente ya pide solicitar el código y avisar por este chat. Después
 * de esa guía se aceptan confirmaciones breves o frases claras de que ya lo
 * solicitaron; fuera de la guía, estas palabras nunca habilitan la consulta.
 */
export function isNetflixCodeRequestConfirmation(text: string | null | undefined) {
  if (isNetflixCodeKeyword(text)) return true;
  const normalized = normalize(text)
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized || normalized.length > 120) return false;
  if (/^(?:si|ok|okay|oki|dale|listo|ya|hecho|perfecto|claro|de una|correcto)(?: (?:por favor|porfa|gracias|ya|lo hice|lo solicite|lo pedi|enviado))?$/.test(normalized)) return true;
  return /^(?:(?:ya )?(?:lo )?(?:solicite|pedi|envie)(?: el)?(?: codigo| correo)?|ya (?:me )?llego (?:el )?codigo|el codigo ya llego|si ya lo (?:solicite|pedi|envie))(?: (?:por favor|porfa|gracias))?$/.test(normalized);
}

type Chat = Pick<typeof schema.conversation.$inferSelect, "aiControlVersion" | "whatsappWebAccountId">;

function approvalId(chat: Chat, guideId: string, subscription: { subscriptionId: number; orderId: number }) {
  const line = chat.whatsappWebAccountId ?? "";
  const binding = [guideId, chat.aiControlVersion, line, subscription.orderId, subscription.subscriptionId];
  return `nfxguide_${createHash("sha256").update(JSON.stringify(binding)).digest("hex")}`;
}

async function lastMessages(organizationId: string, conversationId: string) {
  const m = schema.message;
  const db = getDb();
  const where = and(eq(m.organizationId, organizationId), eq(m.conversationId, conversationId));
  const order = [desc(sql`COALESCE(${m.waTimestamp}, ${m.createdAt})`), desc(m.createdAt), desc(m.id)];
  const fields = { id: m.id, text: m.text, direction: m.direction, status: m.status, createdAt: m.createdAt, waTimestamp: m.waTimestamp };
  const [[message], [outbound]] = await Promise.all([
    db.select(fields).from(m).where(where).orderBy(...order).limit(1),
    db.select(fields).from(m).where(and(where, eq(m.direction, "out"))).orderBy(...order).limit(1),
  ]);
  return { message, outbound };
}

async function netflixSubscription(organizationId: string, conversationId: string) {
  const s = schema.saleReminder;
  const linked = await getDb().select({ subscriptionId: s.subscriptionId, orderId: s.orderId }).from(s).where(and(
    eq(s.organizationId, organizationId), eq(s.conversationId, conversationId),
    gte(s.expiresOn, new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bogota" }).format(new Date())),
    sql`LOWER(${s.platformName}) LIKE '%netflix%'`,
  )).limit(2);
  return linked.length === 1 ? linked[0] : undefined;
}

async function eligibleChat(organizationId: string, conversationId: string, guide: boolean) {
  const state = await automationState(organizationId, conversationId, { netflixGuide: guide });
  if (!state || state.reason || state.conversation.channel !== "whatsapp" || state.conversation.hiddenAt
    || (guide && !state.conversation.whatsappWebAccountId)) return null;
  if (guide && state.conversation.whatsappWebAccountId) {
    const a = schema.whatsappWebAccount;
    const [account] = await getDb().select({ phone: a.phone }).from(a)
      .where(and(eq(a.organizationId, organizationId), eq(a.id, state.conversation.whatsappWebAccountId))).limit(1);
    if (!account || isWhatsappWebAutomationPaused(state.conversation.whatsappWebAccountId, account.phone)) return null;
  }
  return (await getStreamingBoxCodeAutomation(organizationId)).enabled ? state.conversation : null;
}

function activeApproval(organizationId: string, conversationId: string, id: string) {
  const e = schema.automationEvent;
  return and(eq(e.id, id), eq(e.conversationId, conversationId), eq(e.organizationId, organizationId),
    eq(e.reason, "netflix_guide"), gte(e.createdAt, new Date(Date.now() - GUIDE_TTL_MS)));
}

export async function authorizeNetflixTemporaryGuide(organizationId: string, conversationId: string, actorId: string, messageId: string, text: string) {
  if (!isNetflixTemporaryGuide(text)) return false;
  const m = schema.message;
  const [message] = await getDb().select({ text: m.text, direction: m.direction, status: m.status }).from(m).where(and(
    eq(m.organizationId, organizationId), eq(m.conversationId, conversationId), eq(m.id, messageId),
  )).limit(1);
  if (message?.direction !== "out" || message.status === "failed" || !isNetflixTemporaryGuide(message.text)) return false;
  const chat = await eligibleChat(organizationId, conversationId, true);
  if (!chat) return false;
  const subscription = await netflixSubscription(organizationId, conversationId);
  if (!subscription) return false;
  const db = getDb();
  const cooldown = schema.streamingBoxCodeOrderCooldown;
  const [recent] = await db.select({ id: cooldown.id }).from(cooldown).where(and(
    eq(cooldown.organizationId, organizationId), eq(cooldown.orderId, subscription.orderId),
    gte(cooldown.requestedAt, new Date(Date.now() - COOLDOWN_MS)),
  )).limit(1);
  if (recent) return false;
  const current = await eligibleChat(organizationId, conversationId, true);
  if (!current || current.aiControlVersion !== chat.aiControlVersion ||
    current.whatsappWebAccountId !== chat.whatsappWebAccountId) return false;
  await db.insert(schema.automationEvent).values({
    id: approvalId(current, messageId, subscription), organizationId, conversationId, actorId,
    kind: "control", reason: "netflix_guide", messageId,
  });
  // Cubre un «CÓDIGO» que entró mientras se registraba el mensaje guía.
  const { message: latest, outbound } = await lastMessages(organizationId, conversationId);
  if (outbound?.id === messageId && latest?.direction === "in" && isNetflixCodeRequestConfirmation(latest.text)) {
    await handleGuidedNetflixCode(organizationId, conversationId, latest.id);
  }
  return true;
}

/** Solo se llama para mensajes entrantes nuevos o al terminar de confirmar la guía. */
export async function handleGuidedNetflixCode(organizationId: string, conversationId: string, inboundId: string) {
  try {
    const { message, outbound } = await lastMessages(organizationId, conversationId);
    if (message?.id !== inboundId || !isNetflixTemporaryGuide(outbound?.text)
      || !isNetflixCodeRequestConfirmation(message.text)) return false;
    const outcome = await deliverNetflixCode(organizationId, conversationId, inboundId);
    if (!outcome.ok) {
      const body = await outcome.json() as { error?: { code?: string } };
      if (body.error?.code !== "duplicate_code_request") {
        await auditAutomation(organizationId, "netflix_code_review", conversationId, undefined, inboundId);
      }
    }
    return true;
  } catch {
    await auditAutomation(organizationId, "netflix_code_review", conversationId, undefined, inboundId);
    return true;
  }
}

export async function deliverNetflixCode(organizationId: string, conversationId: string, guidedInboundId?: string, dispatchId?: string): Promise<Response> {
  const db = getDb();
  const contextToken = await automationToken(organizationId, conversationId);
  const { message, outbound } = await lastMessages(organizationId, conversationId);
  if (!contextToken || message?.direction !== "in" || (guidedInboundId && message.id !== guidedInboundId)) {
    return apiError(409, "message_not_latest", "La solicitud ya no corresponde al mensaje más reciente del chat.");
  }
  if (!isNetflixCodeRequestConfirmation(message.text)) {
    return apiError(409, "code_confirmation_required", "La respuesta no confirma que el cliente solicitó el código después de la guía.");
  }
  if (!outbound || outbound.status === "failed" || !isNetflixTemporaryGuide(outbound.text)) {
    return apiError(409, "code_prompt_missing", "No hay una instrucción anterior para solicitar el código.");
  }

  const guided = Boolean(guidedInboundId);
  if (isNetflixTemporaryGuide(outbound.text) !== guided) {
    return apiError(409, "guide_required", "La solicitud requiere una guía vigente del CRM.");
  }
  const chat = await eligibleChat(organizationId, conversationId, guided);
  if (!chat) return apiError(409, "automation_paused", "La automatización de códigos no está disponible para este chat.");

  const subscription = await netflixSubscription(organizationId, conversationId);
  if (!subscription) return apiError(409, "subscription_ambiguous", "El chat debe tener una sola suscripción de Netflix vigente.");
  const { subscriptionId, orderId } = subscription;

  if (guided) {
    const sentAt = outbound.waTimestamp ?? outbound.createdAt;
    const inboundAt = message.waTimestamp ?? message.createdAt;
    if (inboundAt <= sentAt || Date.now() - sentAt.getTime() >= GUIDE_TTL_MS) {
      return apiError(409, "guide_expired", "La guía ya venció o es posterior al mensaje del cliente.");
    }
    const approval = approvalId(chat, outbound.id, subscription);
    const [used] = await db.update(schema.automationEvent).set({ reason: "netflix_guide_used" })
      .where(activeApproval(organizationId, conversationId, approval));
    if (used.affectedRows !== 1) {
      const e = schema.automationEvent;
      const [existing] = await db.select({ reason: e.reason }).from(e).where(and(
        eq(e.id, approval), eq(e.organizationId, organizationId), eq(e.conversationId, conversationId),
      )).limit(1);
      if (existing?.reason === "netflix_guide_used") return apiError(409, "duplicate_code_request", "La guía ya se usó.");
      return apiError(409, "guide_expired", "No hay una guía vigente para esta solicitud.");
    }
  }
  if (await automationToken(organizationId, conversationId) !== contextToken) {
    return apiError(409, "message_not_latest", "La solicitud ya no corresponde al estado del chat.");
  }

  const requestId = newId("streamingBoxCodeRequest");
  const now = new Date();
  const cooldownBefore = new Date(now.getTime() - COOLDOWN_MS);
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
      conversationId,
      inboundMessageId: message.id,
      subscriptionId,
      status: "requesting",
      createdAt: now,
      updatedAt: now,
    });
    await auditAutomation(organizationId, "netflix_code_requesting", conversationId, undefined, message.id);
    publishCodeRequestChanged(organizationId, conversationId);
  } catch {
    // El mensaje pudo disparar dos turnos simultáneos. El registro único por
    // mensaje impide volver a consultar el proveedor.
    return apiError(409, "duplicate_code_request", "Este mensaje ya inició una consulta de código.");
  }

  let code: string;
  try {
    if (await automationToken(organizationId, conversationId) !== contextToken) {
      await updateCodeRequestStatus(organizationId, conversationId, requestId, "failed", message.id);
      return apiError(409, "message_not_latest", "La solicitud ya no corresponde al estado del chat.");
    }
    code = await requestNetflixCode(organizationId, subscriptionId);
  } catch (error) {
    await updateCodeRequestStatus(organizationId, conversationId, requestId, "failed", message.id);
    return failure(error);
  }

  try {
    const sent = await sendText({
      conversationId,
      organizationId,
      text: `Tu código de acceso de Netflix es: ${code}`,
      aiGenerated: true,
      contextToken,
      dispatchId,
      expectedWhatsappWebAccountId: chat.whatsappWebAccountId ?? undefined,
      ...(guided ? { netflixGuideDelivery: async () => {
        const current = await eligibleChat(organizationId, conversationId, true);
        const linked = await netflixSubscription(organizationId, conversationId);
        return current?.aiControlVersion === chat.aiControlVersion
          && current.whatsappWebAccountId === chat.whatsappWebAccountId
          && linked?.orderId === orderId && linked.subscriptionId === subscriptionId;
      } } : {}),
    });
    await updateCodeRequestStatus(organizationId, conversationId, requestId, "sent", sent.messageId);
    return Response.json({ ok: true, sent: true, platform: "Netflix" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await updateCodeRequestStatus(organizationId, conversationId, requestId, "failed", message.id);
    if (error instanceof SendError) return apiError(409, error.code, "No se pudo entregar el código. La conversación requiere revisión.");
    throw error;
  } finally {
    code = "";
  }
}

async function updateCodeRequestStatus(
  organizationId: string,
  conversationId: string,
  requestId: string,
  status: "sent" | "failed",
  messageId: string,
) {
  await getDb().update(schema.streamingBoxCodeRequest).set({
    status,
    ...(status === "sent" ? { messageId } : {}),
    updatedAt: new Date(),
  }).where(and(
    eq(schema.streamingBoxCodeRequest.id, requestId),
    eq(schema.streamingBoxCodeRequest.organizationId, organizationId),
  ));
  await auditAutomation(organizationId, status === "sent" ? "netflix_code_sent" : "netflix_code_failed", conversationId, undefined, messageId);
  publishCodeRequestChanged(organizationId, conversationId);
}

function publishCodeRequestChanged(organizationId: string, conversationId: string) {
  try {
    publish(organizationId, { type: "conversation.updated", data: { conversation: { id: conversationId } } });
  } catch {
    console.error("[netflix-code] No se pudo actualizar el estado visible en la Bandeja");
  }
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
