import { and, desc, eq, ne } from "drizzle-orm";
import { automationState, automationToken } from "@/server/dispatch/audit";
import { redactConversationText } from "@/lib/conversation-redaction";
import { AWAY_MESSAGE } from "@/lib/away-mode";
import { getDb, schema } from "@/lib/db";
import { apiError } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { serializeFicha } from "@/server/bot/ficha";
import { findContactByIdentity } from "@/server/inbox/identity";
import { conversationWindowPolicy } from "@/server/inbox/window-policy";
import { citasParaContexto } from "@/server/agenda/context";
import { anuncioDelContacto } from "@/server/attribution/store";

export const dynamic = "force-dynamic";

/**
 * Contexto conversacional para un cerebro externo (solo lectura).
 * GET /api/bot/context?identity=... | ?waIdentity=... | ?conversationId=...
 *
 * `identity` es el nombre neutro (hay contactos que no son de WhatsApp).
 * `waIdentity` se mantiene aceptado y presente en la respuesta porque es
 * contrato publicado: hay cerebros externos en produccion que dependen de el.
 * No tiene fecha de retiro.
 *
 * Incluye hasta 30 mensajes recientes sin entregas/códigos para incorporar
 * intervenciones humanas a la decisión comercial y un token de vigencia.
 * Lo que aquí sale es lo que solo el CRM sabe — quién es la
 * persona, si un humano tomó el control y si la ventana de 24 h sigue abierta
 * (y, con la agenda encendida, qué citas tiene: `booking`).
 *
 * 031 — `adOrigen`: de qué anuncio llegó la persona, o `null`. Antes un
 * cerebro delante del CRM lo leía del `referral` del webhook de Meta; con el
 * despacho el webhook ya no le llega, y esto es lo que lo reemplaza. Misma
 * llave y misma forma que en Vocero Cloud. El `ctwa_clid` no sale: solo si
 * existe.
 */
export async function GET(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;

  const organizationId = await resolveInstanceOrg();
  if (!organizationId) {
    return apiError(409, "no_org", "La instancia aún no tiene organización");
  }

  const url = new URL(req.url);
  const waIdentity =
    url.searchParams.get("identity") ?? url.searchParams.get("waIdentity");
  const conversationId = url.searchParams.get("conversationId");
  if (!waIdentity && !conversationId) {
    return apiError(422, "invalid", "Falta identity (o waIdentity) o conversationId");
  }

  const db = getDb();

  let contact: typeof schema.contact.$inferSelect | undefined;
  let conversation: typeof schema.conversation.$inferSelect | undefined;

  if (conversationId) {
    const rows = await db
      .select({ conversation: schema.conversation, contact: schema.contact })
      .from(schema.conversation)
      .innerJoin(
        schema.contact,
        eq(schema.conversation.contactId, schema.contact.id)
      )
      .where(
        and(
          eq(schema.conversation.organizationId, organizationId),
          eq(schema.conversation.id, conversationId)
        )
      )
      .limit(1);
    contact = rows[0]?.contact;
    conversation = rows[0]?.conversation;
  } else if (waIdentity) {
    // Exacta primero; si no, la reconciliación de la ingesta (R11): quien
    // escribió con teléfono y ahora llega solo con BSUID es el mismo contacto.
    contact = await findContactByIdentity(organizationId, waIdentity);
    if (contact) {
      // La conversación del Laboratorio jamás se resuelve por identidad: ese
      // camino es para el bot de producción, que nunca debe hablarle a un
      // cliente simulado.
      const convs = await db
        .select()
        .from(schema.conversation)
        .where(
          and(
            eq(schema.conversation.organizationId, organizationId),
            eq(schema.conversation.contactId, contact.id),
            eq(schema.conversation.isTest, false)
          )
        )
        .limit(1);
      conversation = convs[0];
    }
  }

  if (!contact || !conversation) {
    return apiError(404, "not_found", "Conversación no encontrada");
  }
  const controlToken = await automationToken(organizationId, conversation.id);
  const state = conversation.isTest ? null : await automationState(organizationId, conversation.id);
  const recent = await db.select({ direction: schema.message.direction, text: schema.message.text, type: schema.message.type, ai: schema.message.aiGenerated, origin: schema.message.origin, status: schema.message.status, createdAt: schema.message.createdAt })
    .from(schema.message).where(and(eq(schema.message.organizationId, organizationId), eq(schema.message.conversationId, conversation.id), ne(schema.message.status, "failed")))
    .orderBy(desc(schema.message.createdAt), desc(schema.message.id)).limit(60);
  const chronological = recent.reverse();
  const lastAgentIndex = chronological.findLastIndex((message) =>
    message.direction === "out" && message.ai && message.origin === "ai"
      && ["sent", "delivered", "read"].includes(message.status)
  );
  const humanAttention = {
    afterAgentAt: lastAgentIndex >= 0 ? chronological[lastAgentIndex]!.createdAt.toISOString() : null,
    messages: chronological.slice(lastAgentIndex + 1)
      .filter((message) => message.direction === "out" && !message.ai && (message.origin === "operator" || message.origin === "manual") && message.status !== "failed")
      .slice(-8)
      .flatMap((message) => {
        const text = redactConversationText(message.text ?? "", 500);
        return text.trim() ? [{ at: message.createdAt.toISOString(), text }] : [];
      }),
  };

  const [leadRows, booking, anuncio] = await Promise.all([
    db
      .select({ lead: schema.lead, stage: schema.pipelineStage })
      .from(schema.lead)
      .innerJoin(
        schema.pipelineStage,
        eq(schema.lead.stageId, schema.pipelineStage.id)
      )
      .where(
        and(
          eq(schema.lead.organizationId, organizationId),
          eq(schema.lead.contactId, contact.id)
        )
      )
      .limit(1),
    citasParaContexto(organizationId, contact.id),
    anuncioDelContacto(organizationId, contact.id),
  ]);

  const window = conversationWindowPolicy(
    conversation.channel,
    conversation.lastInboundAt
  );

  return Response.json({
    // Contexto acotado y sin entregas/códigos: incorpora las intervenciones humanas.
    recentMessages: chronological.filter((m) => !(m.ai && m.text === AWAY_MESSAGE)).map((m) => {
      const text = m.text ?? "";
      const redacted = redactConversationText(text, 2000);
      const secret = redacted.startsWith("[mensaje con datos de acceso")
        || /^[\dA-Z_-]{4,64}$/.test(text.trim())
        || /\bc[oó]digo de acceso de netflix es:\s*\d{4,8}\b/i.test(text);
      return {
        role: m.direction === "in" ? "user" : "assistant",
        content: secret ? "[entrega o código oculto]" : redacted,
      };
    }),
    humanAttention,
    contact: {
      id: contact.id,
      name: contact.name,
      /** Nombre neutro (014). Preferir este en clientes nuevos. */
      identity: contact.waIdentity,
      /** Alias heredado: sigue aqui para no romper bots ya desplegados. */
      waIdentity: contact.waIdentity,
      channel: contact.channel,
      phone: contact.phone,
      // Las conversaciones de revendedores siempre quedan para atención manual.
      isReseller: contact.isReseller,
      ficha: serializeFicha(contact),
    },
    conversation: {
      id: conversation.id,
      controlToken,
      // Una sola verdad para el bot: si hay handoff, la IA está apagada
      // aunque el flag siga en true.
      // También frena al bot cuando el contacto está marcado como revendedor,
      // aunque el interruptor general o el de la conversación sigan activos.
      aiEnabled:
        conversation.aiEnabled && !conversation.handoffAt && !contact.isReseller && (conversation.isTest || !state?.reason),
      handoffAt: conversation.handoffAt?.toISOString() ?? null,
      windowOpen: window.open,
      windowRemainingMs: window.remainingMs,
    },
    lead: leadRows[0]
      ? { id: leadRows[0].lead.id, stageName: leadRows[0].stage.name }
      : null,
    adOrigen: anuncio
      ? {
          headline: anuncio.headline,
          body: anuncio.body,
          sourceType: anuncio.sourceType,
          sourceUrl: anuncio.sourceUrl,
          hasCtwaClid: anuncio.hasCtwaClid,
          capturedAt: anuncio.capturedAt,
        }
      : null,
    /**
     * 015 — Las citas del contacto. FALTA con la agenda apagada (o si no se
     * pudieron leer): un cerebro que no lo recibe no afirma nada sobre citas,
     * y uno que no lo lee no cambia. Aditivo.
     */
    ...(booking ? { booking } : {}),
  });
}
