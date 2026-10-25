import { and, eq } from "drizzle-orm";
import { apiError, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { WHATSAPP_MESSAGE_DELETE_WINDOW_MS, isWhatsappWebMessageIdForAccount } from "@/lib/whatsapp-message-actions";
import { getConversation } from "@/server/inbox/queries";
import { ingestWhatsappWebMessageRevocation } from "@/server/inbox/ingest";
import { deleteWhatsappWebMessageForEveryone } from "@/server/whatsapp-web/client";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; messageId: string }> };

export const POST = withAuth(async (session, _req: Request, context: Params) => {
  const { id: conversationId, messageId } = await context.params;
  const conversation = await getConversation(session.organizationId, conversationId);
  if (!conversation) return apiError(404, "not_found", "Conversación no encontrada");

  const accountId = conversation.conversation.whatsappWebAccountId;
  if (conversation.conversation.channel !== "whatsapp" || !accountId) {
    return apiError(409, "delete_unavailable", "Eliminar para todos está disponible en chats vinculados a WhatsApp Web");
  }

  const [message] = await getDb()
    .select()
    .from(schema.message)
    .where(and(
      eq(schema.message.id, messageId),
      eq(schema.message.organizationId, session.organizationId),
      eq(schema.message.conversationId, conversationId)
    ))
    .limit(1);
  if (!message) return apiError(404, "not_found", "Mensaje no encontrado");
  if (message.type === "revoked") {
    return apiError(409, "already_deleted", "Este mensaje ya fue eliminado para todos");
  }
  if (
    (message.direction !== "out" && !(message.direction === "in" && conversation.contact.isGroup)) ||
    message.status === "pending" ||
    message.status === "failed" ||
    !isWhatsappWebMessageIdForAccount(message.waMessageId, accountId)
  ) {
    return apiError(409, "delete_unavailable", "Solo puedes eliminar para todos mensajes enviados desde esta línea de WhatsApp Web");
  }

  const sentAt = (message.waTimestamp ?? message.createdAt).getTime();
  const age = Date.now() - sentAt;
  if (!Number.isFinite(sentAt) || age < 0 || age > WHATSAPP_MESSAGE_DELETE_WINDOW_MS) {
    return apiError(409, "delete_window_expired", "WhatsApp solo permite eliminar para todos dentro de las primeras 48 horas");
  }

  try {
    await deleteWhatsappWebMessageForEveryone({
      organizationId: session.organizationId,
      accountId,
      waMessageId: message.waMessageId,
    });
  } catch (error) {
    return apiError(
      409,
      "whatsapp_delete_failed",
      error instanceof Error ? error.message : "WhatsApp no permitió eliminar el mensaje para todos"
    );
  }

  const updatedMessage = await ingestWhatsappWebMessageRevocation({
    organizationId: session.organizationId,
    waMessageId: message.waMessageId,
    placeholder: message.direction === "out"
      ? "Eliminaste este mensaje."
      : "Este mensaje fue eliminado por un administrador.",
  });
  if (!updatedMessage) {
    return apiError(502, "message_sync_failed", "WhatsApp eliminó el mensaje, pero no se pudo actualizar la conversación. Actualiza el chat.");
  }
  return Response.json({ message: updatedMessage });
});
