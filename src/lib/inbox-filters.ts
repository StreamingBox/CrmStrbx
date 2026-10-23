import type { ConversationKindFilter } from "@/lib/whatsapp-groups";

/** Combina el tipo de conversación con el filtro de no leídas de la bandeja. */
export function filterInboxConversations<
  T extends { contact: { isGroup: boolean }; unreadCount: number },
>(
  conversations: readonly T[],
  kind: ConversationKindFilter,
  unreadOnly: boolean,
): T[] {
  return conversations.filter(
    (conversation) =>
      (kind === "all" || conversation.contact.isGroup === (kind === "groups")) &&
      (!unreadOnly || conversation.unreadCount > 0),
  );
}
