import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { replacementMessage, type SupportTicket } from "@/lib/streaming-box-support/api";
import { SendError, sendText } from "@/server/inbox/send";

type Ticket = Pick<SupportTicket, "id" | "subscriptionId" | "status" | "resolutionType" | "resolutionMessage" | "newAccountId">;
export class SupportDeliveryError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

/** El claim durable precede al envío; una respuesta perdida nunca lo repite. */
export async function handleSupportTicket(input: {
  organizationId: string; conversationId: string; action: "register" | "deliver"; ticket: Ticket;
}) {
  const db = getDb();
  const t = schema.streamingBoxSupportDelivery;
  const [chat] = await db.select({ accountId: schema.conversation.whatsappWebAccountId })
    .from(schema.conversation)
    .innerJoin(schema.contact, and(eq(schema.contact.id, schema.conversation.contactId), eq(schema.contact.organizationId, input.organizationId)))
    .where(scoped(schema.conversation.organizationId, input.organizationId,
      eq(schema.conversation.id, input.conversationId), eq(schema.conversation.channel, "whatsapp"), eq(schema.contact.isGroup, false)))
    .limit(1);
  if (!chat) throw new SupportDeliveryError(404, "not_found", "No se encontró un chat individual de WhatsApp.");
  const where = scoped(t.organizationId, input.organizationId, eq(t.ticketId, input.ticket.id));
  await db.insert(t).values({
    id: newId("streamingBoxSupportDelivery"), organizationId: input.organizationId,
    conversationId: input.conversationId, ticketId: input.ticket.id, subscriptionId: input.ticket.subscriptionId,
  }).onDuplicateKeyUpdate({ set: { ticketId: input.ticket.id } });
  const [stored] = await db.select().from(t).where(where).limit(1);
  if (!stored || stored.conversationId !== input.conversationId || stored.subscriptionId !== input.ticket.subscriptionId) {
    throw new SupportDeliveryError(409, "ticket_conflict", "Este caso ya está asociado a otra conversación o suscripción.");
  }
  if (input.action === "register") return { status: stored.status, messageId: stored.messageId };
  const text = replacementMessage(input.ticket);
  if (!text) throw new SupportDeliveryError(422, "not_replaced", "La API todavía no confirmó un reemplazo con datos de entrega.");
  if (stored.status === "sent") {
    if (stored.newAccountId !== input.ticket.newAccountId) {
      throw new SupportDeliveryError(409, "replacement_changed", "El reemplazo de este caso cambió. Revisa el historial antes de entregar otra cuenta.");
    }
    return { status: "sent", messageId: stored.messageId };
  }
  const [claim] = await db.update(t).set({ status: "sending", newAccountId: input.ticket.newAccountId, updatedAt: new Date() })
    .where(and(where, inArray(t.status, ["registered", "failed"])));
  if (claim.affectedRows !== 1) {
    throw new SupportDeliveryError(409, "delivery_uncertain", "Hay un envío en curso o sin confirmar. Revisa el chat antes de reenviar; el reemplazo no se repetirá.");
  }
  try {
    const sent = await sendText({
      organizationId: input.organizationId, conversationId: input.conversationId, text,
      expectedWhatsappWebAccountId: chat.accountId ?? undefined,
    });
    await db.update(t).set({ status: "sent", messageId: sent.messageId, updatedAt: new Date() }).where(where);
    return { status: "sent", messageId: sent.messageId };
  } catch (error) {
    // Solo estos errores ocurren antes de intentar entregar al transporte.
    const safe = error instanceof SendError && ["not_connected", "reconnect_required", "window_closed", "message_limit", "text_too_long", "sandbox_violation"].includes(error.code);
    await db.update(t).set({ status: safe ? "failed" : "needs_review", updatedAt: new Date() }).where(where);
    throw new SupportDeliveryError(safe ? 409 : 502, safe ? "delivery_failed" : "delivery_uncertain",
      safe ? "La cuenta fue reemplazada, pero no se pudo enviar. Revisa la conexión o ventana de WhatsApp y reintenta solo la entrega."
        : "No se pudo confirmar el envío. Revisa el historial del chat; no vuelvas a crear el reporte ni el reemplazo.");
  }
}
