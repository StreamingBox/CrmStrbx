import type { ConversationKindFilter } from "@/lib/whatsapp-groups";

/** Combina el tipo de conversación con el filtro de no leídas de la bandeja. */
export function filterInboxConversations<
  T extends {
    contact: { isGroup: boolean };
    unreadCount: number;
    tags: readonly { id: string }[];
  },
>(
  conversations: readonly T[],
  kind: ConversationKindFilter,
  unreadOnly: boolean,
  tagIds: readonly string[] = [],
): T[] {
  const selectedTags = new Set(tagIds);
  return conversations.filter(
    (conversation) =>
      (kind === "all" || conversation.contact.isGroup === (kind === "groups")) &&
      (!unreadOnly || conversation.unreadCount > 0) &&
      (selectedTags.size === 0 || conversation.tags.some((tag) => selectedTags.has(tag.id))),
  );
}
