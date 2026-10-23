import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { getConversation } from "@/server/inbox/queries";
import { serializeMessage } from "@/server/inbox/ingest";
import { publish } from "@/server/events/bus";
import { editWhatsappWebMessage } from "@/server/whatsapp-web/client";
import { isWhatsappWebMessageIdForAccount } from "@/lib/whatsapp-message-actions";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; messageId: string }> };
const editSchema = z.object({
  text: z.string().trim().min(1).max(4096),
});

export const PATCH = withAuth(async (session, req: Request, context: Params) => {
  const { id: conversationId, messageId } = await context.params;
  const parsed = await parseBody(req, editSchema);
  if (!parsed.ok) return parsed.response;

  const row = await getConversation(session.organizationId, conversationId);
  if (!row) return apiError(404, "not_found", "Conversación no encontrada");
  const accountId = row.conversation.whatsappWebAccountId;
  if (row.conversation.channel !== "whatsapp" || !accountId) {
    return apiError(409, "edit_unavailable", "Editar mensajes está disponible solo en chats vinculados a WhatsApp Web");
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
  if (
    message.direction !== "out" ||
    message.type !== "text" ||
    message.status === "pending" ||
    message.status === "failed" ||
    !isWhatsappWebMessageIdForAccount(message.waMessageId, accountId)
  ) {
    return apiError(409, "edit_unavailable", "Solo puedes editar mensajes de texto enviados desde esta línea de WhatsApp Web");
  }

  try {
    await editWhatsappWebMessage({
      organizationId: session.organizationId,
      accountId,
      waMessageId: message.waMessageId,
      text: parsed.data.text,
    });
  } catch (error) {
    return apiError(
      409,
      "whatsapp_edit_failed",
      error instanceof Error ? error.message : "WhatsApp no permitió editar el mensaje"
    );
  }

  const editedAt = new Date();
  await getDb()
    .update(schema.message)
    .set({ text: parsed.data.text, editedAt })
    .where(and(
      eq(schema.message.id, message.id),
      eq(schema.message.organizationId, session.organizationId),
      eq(schema.message.conversationId, conversationId),
      eq(schema.message.direction, "out"),
      eq(schema.message.type, "text")
    ));
  const [updated] = await getDb()
    .select()
    .from(schema.message)
    .where(and(
      eq(schema.message.id, message.id),
      eq(schema.message.organizationId, session.organizationId),
      eq(schema.message.conversationId, conversationId)
    ))
    .limit(1);
  if (!updated) return apiError(409, "message_disappeared", "El mensaje ya no está disponible en este chat");

  const payload = serializeMessage(updated);
  publish(session.organizationId, {
    type: "message.updated",
    data: { conversationId, message: payload },
  });
  return Response.json({ message: payload });
});
