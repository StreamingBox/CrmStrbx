import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { normalizeConversationTagName } from "@/lib/conversation-tags";
import { publish } from "@/server/events/bus";
import {
  clearConversationHistory,
  setConversationSystemMarker,
} from "@/server/inbox/chat-actions";
import { getConversation, serializeConversation, updateConversation } from "@/server/inbox/queries";
import {
  performWhatsappWebChatAction,
  whatsappWebChatState,
} from "@/server/whatsapp-web/client";

export const dynamic = "force-dynamic";

const actionSchema = z.object({
  action: z.enum([
    "toggleArchive",
    "toggleFavorite",
    "mute8Hours",
    "muteOneWeek",
    "muteForever",
    "unmute",
    "togglePin",
    "markUnread",
    "toggleHidden",
    "toggleBlock",
    "addContact",
    "clear",
  ]),
});

type Params = { params: Promise<{ id: string }> };

function markerIsSet(
  tags: NonNullable<Awaited<ReturnType<typeof getConversation>>>["tags"],
  marker: "Archivado" | "Favoritos"
) {
  const key = normalizeConversationTagName(marker).toLowerCase();
  return tags.some((tag) => normalizeConversationTagName(tag.name).toLowerCase() === key);
}

async function stateForConversation(
  organizationId: string,
  row: NonNullable<Awaited<ReturnType<typeof getConversation>>>
) {
  if (row.conversation.channel !== "whatsapp" || !row.conversation.whatsappWebAccountId) {
    return { available: false, reason: "Este chat no pertenece a una sesión de WhatsApp Web" };
  }
  return whatsappWebChatState({
    organizationId,
    accountId: row.conversation.whatsappWebAccountId,
    identity: row.contact.waIdentity,
    phone: row.contact.phone,
    isGroup: row.contact.isGroup,
  });
}

async function publishUpdated(organizationId: string, id: string) {
  const row = await getConversation(organizationId, id);
  if (!row) return;
  const conversation = serializeConversation(
    row.conversation,
    row.contact,
    null,
    null,
    row.anuncio,
    row.whatsappAccount,
    row.tags
  );
  publish(organizationId, { type: "conversation.updated", data: { conversation } });
}

export const GET = withAuth(async (session, _req: Request, context: Params) => {
  const { id } = await context.params;
  const row = await getConversation(session.organizationId, id);
  if (!row) return apiError(404, "not_found", "Conversación no encontrada");
  const whatsapp = await stateForConversation(session.organizationId, row);
  return Response.json({
    whatsapp,
    archived: markerIsSet(row.tags, "Archivado"),
    favorite: markerIsSet(row.tags, "Favoritos"),
    hidden: row.conversation.hiddenAt !== null,
  });
});

export const POST = withAuth(async (session, req: Request, context: Params) => {
  const { id } = await context.params;
  const parsed = await parseBody(req, actionSchema);
  if (!parsed.ok) return parsed.response;
  const row = await getConversation(session.organizationId, id);
  if (!row) return apiError(404, "not_found", "Conversación no encontrada");

  const action = parsed.data.action;
  const whatsappAction = async (
    nativeAction: Parameters<typeof performWhatsappWebChatAction>[0]["action"]
  ) => {
    if (row.conversation.channel !== "whatsapp" || !row.conversation.whatsappWebAccountId) {
      throw new Error("Este chat no está vinculado a WhatsApp Web");
    }
    return performWhatsappWebChatAction({
      organizationId: session.organizationId,
      accountId: row.conversation.whatsappWebAccountId,
      identity: row.contact.waIdentity,
      phone: row.contact.phone,
      name: row.contact.name,
      isGroup: row.contact.isGroup,
      action: nativeAction,
    });
  };

  let whatsapp: Awaited<ReturnType<typeof stateForConversation>> | null = null;
  let warning: string | undefined;

  try {
    switch (action) {
      case "toggleHidden": {
        const hiddenAt = row.conversation.hiddenAt ? null : new Date();
        await getDb().update(schema.conversation)
          .set({ hiddenAt, updatedAt: new Date() })
          .where(and(
            eq(schema.conversation.organizationId, session.organizationId),
            eq(schema.conversation.id, id),
          ));
        break;
      }
      case "toggleFavorite": {
        await setConversationSystemMarker(
          session.organizationId,
          id,
          "favorite",
          !markerIsSet(row.tags, "Favoritos")
        );
        break;
      }
      case "toggleArchive": {
        whatsapp = await whatsappAction("toggleArchive");
        await setConversationSystemMarker(
          session.organizationId,
          id,
          "archived",
          whatsapp.archived ?? !markerIsSet(row.tags, "Archivado")
        );
        break;
      }
      case "mute8Hours":
      case "muteOneWeek":
      case "muteForever":
      case "unmute":
      case "togglePin":
      case "toggleBlock":
      case "addContact": {
        if (row.contact.isGroup && (action === "toggleBlock" || action === "addContact")) {
          return apiError(422, "invalid_chat_action", "Esta opción solo aplica a chats individuales");
        }
        whatsapp = await whatsappAction(action);
        break;
      }
      case "markUnread": {
        await updateConversation(session.organizationId, id, { markUnread: true });
        try {
          whatsapp = await whatsappAction("markUnread");
        } catch {
          warning = "Quedó como no leído en el CRM, pero WhatsApp Web no confirmó el cambio";
        }
        break;
      }
      case "clear": {
        whatsapp = await whatsappAction("clear");
        const cleared = await clearConversationHistory(session.organizationId, id);
        if (!cleared) return apiError(404, "not_found", "Conversación no encontrada");
        publish(session.organizationId, { type: "conversation.cleared", data: { conversationId: id } });
        break;
      }
    }
  } catch (error) {
    return apiError(
      action === "toggleHidden" ? 500 : 502,
      action === "toggleHidden" ? "visibility_update_failed" : "whatsapp_action_failed",
      action === "toggleHidden"
        ? "No se pudo cambiar la visibilidad de la conversación"
        : error instanceof Error ? error.message : "No se pudo completar la acción en WhatsApp Web"
    );
  }

  if (action !== "clear") await publishUpdated(session.organizationId, id);
  const updated = await getConversation(session.organizationId, id);
  return Response.json({
    ok: true,
    ...(whatsapp ? { whatsapp } : {}),
    archived: updated ? markerIsSet(updated.tags, "Archivado") : false,
    favorite: updated ? markerIsSet(updated.tags, "Favoritos") : false,
    hidden: updated ? updated.conversation.hiddenAt !== null : false,
    ...(warning ? { warning } : {}),
  });
});
