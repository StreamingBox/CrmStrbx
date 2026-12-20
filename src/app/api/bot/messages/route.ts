import {
  MAX_TEXT_CHARS_ANY_CHANNEL,
  TEXT_TOO_LONG_ANY_CHANNEL,
} from "@/server/channels/capabilities";
import { and, desc, eq, gte, isNull, ne, sql } from "drizzle-orm";
import { AWAY_MESSAGE } from "@/lib/away-mode";
import { auditAutomation, automationToken } from "@/server/dispatch/audit";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { apiError, parseBody } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { SendError, sendText } from "@/server/inbox/send";
import { guardarRespuestaDePrueba } from "@/server/lab/sandbox";
import { destinoPermitidoParaAutoRespuesta } from "@/server/dispatch/phone-allowlist";
import { pausarPorSoporteDeCuenta } from "@/server/bot/support-intent";
import { anteponerSaludoComercial, saludoDesactualizado, inicioDiaComercial } from "@/lib/commercial-greeting";
import { isWhatsappWebAutomationPaused, whatsappAutomationPauseMessage } from "@/server/whatsapp-web/suspension";
import { awayBlocksCommercial } from "@/server/away/settings";
import { publish } from "@/server/events/bus";
import { isInternalHandoffAnnouncement, isInternalQuickReplyShortcut, isUnconfirmedCommercialCorrection } from "@/lib/internal-handoff-copy";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  conversationId: z.string().min(1),
  // 022: el tope de aquí es el del canal que más admite; el de cada canal
  // lo comprueba el envío y sale como el mismo 422 `invalid_body` de siempre.
  text: z.string().min(1).max(MAX_TEXT_CHARS_ANY_CHANNEL, TEXT_TOO_LONG_ANY_CHANNEL),
  contextToken: z.string().max(120).optional(),
  dispatchId: z.string().min(1).max(128).optional(),
});

// Última barrera: estas frases revelan al cliente que falta stock o que el CRM
// está derivando el caso. La regla comercial debe escalar en silencio.
const INTERNAL_AVAILABILITY_COPY = /(?:\b(?:necesitamos|debemos|vamos a) (?:revisar|confirmar) (?:la )?(?:disponibilidad|stock|existencias)(?: y (?:la )?(?:tarifa|precio))?\b|\b(?:te atenderemos personalmente|te atendera personalmente|te atendera una persona|te atendera el dueno|lo revisara una persona)\b)/;

function normalizedReply(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-CO");
}

/**
 * Envío del cerebro externo A TRAVÉS del CRM: el token de WhatsApp nunca sale
 * de aquí. Usa el mismo camino que el composer de la bandeja (`sendText`), así
 * que el mensaje queda en el hilo marcado como IA, respeta la ventana de 24 h
 * y hereda el guard de sandbox del Laboratorio.
 *
 * 033 — En una conversación de prueba del Laboratorio (`is_test`) la
 * respuesta se GUARDA en el hilo y no se envía: es como un cerebro externo
 * contesta una corrida. Antes respondía 409 `sandbox_violation`.
 *
 * 409 tipados: outside_test_allowlist · ai_paused (un humano tomó la conversación) · window_closed ·
 * sandbox_violation · message_limit (022: el canal no admite más mensajes
 * hasta que el cliente escriba; hoy, el tope de TikTok).
 */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;

  const organizationId = await resolveInstanceOrg();
  if (!organizationId) {
    return apiError(409, "no_org", "La instancia aún no tiene organización");
  }

  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;

  // Gate de handoff: el bot JAMÁS habla sobre una conversación pausada. Se
  // relee aquí porque entre que el bot pidió el contexto y armó su respuesta
  // (segundos de un LLM) el dueño pudo haber tomado la conversación.
  const db = getDb();
  const convs = await db
    .select({
      aiEnabled: schema.conversation.aiEnabled,
      aiResumedAt: schema.conversation.aiResumedAt,
      handoffAt: schema.conversation.handoffAt,
      isTest: schema.conversation.isTest,
      channel: schema.conversation.channel,
      lastInboundAt: schema.conversation.lastInboundAt,
      phone: schema.contact.phone,
      waIdentity: schema.contact.waIdentity,
      isGroup: schema.contact.isGroup,
      whatsappWebAccountId: schema.conversation.whatsappWebAccountId,
    })
    .from(schema.conversation)
    .innerJoin(schema.contact, eq(schema.conversation.contactId, schema.contact.id))
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, body.data.conversationId)
      )
    )
    .limit(1);
  const conv = convs[0];
  if (!conv) return apiError(404, "not_found", "Conversación no encontrada");
  if (!conv.isTest && conv.channel === "whatsapp" && await awayBlocksCommercial(organizationId, conv.lastInboundAt, conv.aiResumedAt)) {
    return apiError(409, "ai_paused", "El negocio está no disponible; la atención comercial volverá con mensajes nuevos al regresar");
  }
  if (!conv.isTest && isWhatsappWebAutomationPaused(conv.whatsappWebAccountId)) {
    return apiError(409, "ai_paused", whatsappAutomationPauseMessage(conv.whatsappWebAccountId));
  }
  if (!conv.isTest && !destinoPermitidoParaAutoRespuesta(conv)) {
    return apiError(409, "outside_test_allowlist", "La respuesta automática está limitada a los contactos de prueba configurados");
  }
  if (!conv.isTest && conv.aiEnabled && !conv.handoffAt) {
    const supportHandoff = await pausarPorSoporteDeCuenta({
      organizationId,
      conversationId: body.data.conversationId,
    });
    if (supportHandoff) {
      return apiError(409, "ai_paused", "La conversación requiere atención humana por soporte");
    }
  }
  if (!conv.aiEnabled || conv.handoffAt) {
    return apiError(409, "ai_paused", "La IA está en pausa en esta conversación");
  }
  if (body.data.contextToken && body.data.contextToken !== await automationToken(organizationId, body.data.conversationId)) {
    await auditAutomation(organizationId, "stale_turn", body.data.conversationId);
    return apiError(409, "reply_superseded", "La conversación cambió mientras se preparaba la respuesta.");
  }
  if (conv.isTest) {
    const guardada = await guardarRespuestaDePrueba({
      organizationId,
      conversationId: body.data.conversationId,
      text: body.data.text,
    });
    return Response.json({ messageId: guardada.messageId, status: "sent" });
  }

  // Último control independiente del agente: los anuncios de escalado,
  // promesas de revisión por el dueño y atajos internos no se envían. Se
  // retiene el texto, se pausa la IA y se deja el chat en atención humana.
  if (isInternalHandoffAnnouncement(body.data.text) || isInternalQuickReplyShortcut(body.data.text)) {
    const now = new Date();
    const [updated] = await db
      .update(schema.conversation)
      .set({
        aiEnabled: false,
        aiControlVersion: sql`${schema.conversation.aiControlVersion}+1`,
        handoffAt: now,
        handoffReason: "modelo",
        updatedAt: now,
      })
      .where(and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, body.data.conversationId),
        eq(schema.conversation.aiEnabled, true),
        isNull(schema.conversation.handoffAt),
      ));
    if (updated.affectedRows === 1) {
      await auditAutomation(organizationId, "model_handoff:unclassified", body.data.conversationId);
      publish(organizationId, {
        type: "conversation.updated",
        data: {
          conversation: { id: body.data.conversationId },
          attentionRequired: { reason: "unclassified" },
        },
      });
    }
    return apiError(409, "ai_paused", "Respuesta retenida y conversación asignada a atención humana");
  }

  if (
    INTERNAL_AVAILABILITY_COPY.test(normalizedReply(body.data.text)) ||
    isUnconfirmedCommercialCorrection(body.data.text)
  ) {
    const now = new Date();
    const [updated] = await db
      .update(schema.conversation)
      .set({
        aiEnabled: false,
        aiControlVersion: sql`${schema.conversation.aiControlVersion}+1`,
        handoffAt: now,
        handoffReason: "modelo",
        updatedAt: now,
      })
      .where(and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, body.data.conversationId),
        eq(schema.conversation.aiEnabled, true),
        isNull(schema.conversation.handoffAt),
      ));
    if (updated.affectedRows === 1) {
      await auditAutomation(organizationId, "model_handoff:unconfirmed_offer", body.data.conversationId);
      publish(organizationId, {
        type: "conversation.updated",
        data: {
          conversation: { id: body.data.conversationId },
          attentionRequired: { reason: "unconfirmed_offer" },
        },
      });
    }
    return apiError(409, "ai_paused", "Respuesta retenida y conversación escalada a atención humana");
  }

  try {
    let responseText = body.data.text;
    if (conv.channel === "whatsapp" && !conv.isGroup) {
      const [recentMessages, previousOutbound] = await Promise.all([
        db.select({ direction: schema.message.direction, text: schema.message.text })
          .from(schema.message)
          .where(and(
            eq(schema.message.organizationId, organizationId),
            eq(schema.message.conversationId, body.data.conversationId),
          ))
          .orderBy(desc(schema.message.createdAt))
          .limit(25),
        db.select({ id: schema.message.id })
          .from(schema.message)
          .where(and(
            eq(schema.message.organizationId, organizationId),
            eq(schema.message.conversationId, body.data.conversationId),
            eq(schema.message.direction, "out"),
            gte(schema.message.createdAt, inicioDiaComercial()),
            ne(schema.message.status, "failed"),
            sql`NOT (${schema.message.aiGenerated}=1 AND coalesce(${schema.message.text},'')=${AWAY_MESSAGE})`,
          ))
          .limit(1),
      ]);
      const lastOutboundIndex = recentMessages.findIndex((message) => message.direction === "out");
      const unhandledInbound = recentMessages
        .slice(0, lastOutboundIndex < 0 ? recentMessages.length : lastOutboundIndex)
        .filter((message) => message.direction === "in");
      if (!previousOutbound.length && saludoDesactualizado(responseText, unhandledInbound.map((message) => message.text))) {
        return apiError(409, "reply_superseded", "El cliente ya indicó la plataforma; se omite la pregunta inicial y se conserva su nuevo turno");
      }
      if (!previousOutbound.length) {
        responseText = anteponerSaludoComercial(responseText);
      }
    }
    const result = await sendText({
      conversationId: body.data.conversationId,
      organizationId,
      text: responseText,
      aiGenerated: true,
      contextToken: body.data.contextToken,
      dispatchId: body.data.dispatchId,
    });
    await auditAutomation(organizationId, "sent", body.data.conversationId, undefined, result.messageId);
    const tokenParts = body.data.contextToken?.split(":");
    return Response.json({ messageId: result.messageId, ...(tokenParts?.length === 2 ? { contextToken: `${tokenParts[0]}:${Number(tokenParts[1])+1}` } : {}) });
  } catch (err) {
    if (err instanceof SendError) {
      if (err.code === "window_closed") {
        return apiError(409, "window_closed", err.message);
      }
      if (err.code === "sandbox_violation") {
        return apiError(409, "sandbox_violation", err.message);
      }
      if (err.code === "message_limit") {
        return apiError(409, "message_limit", err.message);
      }
      // Un texto de más de 4,096 caracteres por WhatsApp ya daba 422
      // `invalid_body` (lo cortaba el esquema): se conserva el código.
      if (err.code === "text_too_long") {
        return apiError(422, "invalid_body", err.message);
      }
      return apiError(502, err.code, err.message);
    }
    throw err;
  }
}
