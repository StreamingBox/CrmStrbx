import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { getConversation } from "@/server/inbox/queries";
import { getWhatsappWebAccount } from "@/server/whatsapp-web/accounts";
import { getWhatsappWebMessageReactionsBatch } from "@/server/whatsapp-web/client";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const messageIdsSchema = z.array(z.string().trim().min(1).max(64)).min(1).max(80);

export const GET = withAuth(async (session, request: Request, context: Params) => {
  const { id: conversationId } = await context.params;
  const conversation = await getConversation(session.organizationId, conversationId);
  if (!conversation) return apiError(404, "not_found", "Conversación no encontrada");

  const accountId = conversation.conversation.whatsappWebAccountId;
  if (conversation.conversation.channel !== "whatsapp" || !accountId) {
    return apiError(409, "reactions_unavailable", "Las reacciones están disponibles en conversaciones vinculadas a WhatsApp Web");
  }

  const parsed = messageIdsSchema.safeParse(new URL(request.url).searchParams.getAll("messageId"));
  if (!parsed.success) return apiError(422, "invalid_query", "Lista de mensajes inválida");
  const requestedIds = [...new Set(parsed.data)];
  const messages = await getDb()
    .select({ id: schema.message.id, waMessageId: schema.message.waMessageId })
    .from(schema.message)
    .where(and(
      eq(schema.message.organizationId, session.organizationId),
      eq(schema.message.conversationId, conversationId),
      inArray(schema.message.id, requestedIds)
    ));

  const validMessages = messages.filter((message) =>
    message.waMessageId?.startsWith(`web:${accountId}:`)
  );
  if (validMessages.length === 0) {
    return Response.json({ reactionsByMessage: {} });
  }
  const account = await getWhatsappWebAccount(session.organizationId, accountId);
  if (account?.connector === "rust") {
    return Response.json({
      reactionsByMessage: Object.fromEntries(validMessages.map((message) => [message.id, []])),
    });
  }

  try {
    const reactionsByWhatsappId = await getWhatsappWebMessageReactionsBatch({
      organizationId: session.organizationId,
      accountId,
      waMessageIds: validMessages.map((message) => message.waMessageId!),
    });
    const reactionsByMessage = Object.fromEntries(validMessages.map((message) => [
      message.id,
      reactionsByWhatsappId[message.waMessageId!] ?? [],
    ]));
    return Response.json({ reactionsByMessage });
  } catch (error) {
    return apiError(
      502,
      "whatsapp_reaction_failed",
      error instanceof Error ? error.message : "No se pudieron consultar las reacciones"
    );
  }
});
