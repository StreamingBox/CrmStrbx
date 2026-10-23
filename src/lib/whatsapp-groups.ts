/** Identidad de chat grupal que WhatsApp Web usa para enviar/recibir. */
export function isWhatsappGroupJid(value: string): boolean {
  return value.endsWith("@g.us");
}

/** Un destino de grupo solo se acepta como JID exacto, nunca como teléfono. */
export function whatsappWebGroupRecipient(
  isGroup: boolean,
  identity: string
): string | null {
  return isGroup && isWhatsappGroupJid(identity) ? identity : null;
}

export function whatsappGroupName(name: string | null | undefined, jid: string): string {
  const title = name?.trim();
  return title || `Grupo ${jid.slice(0, -5)}`;
}

/** Un grupo nunca recibe una respuesta automatizada del agente. */
export function canAutoRespondInWhatsappChat(isGroup: boolean): boolean {
  return !isGroup;
}

export type ConversationKindFilter = "all" | "chats" | "groups";

export function filterConversationsByKind<T extends { contact: { isGroup: boolean } }>(
  conversations: T[],
  filter: ConversationKindFilter
): T[] {
  if (filter === "groups") {
    return conversations.filter((item) => item.contact.isGroup);
  }
  if (filter === "chats") {
    return conversations.filter((item) => !item.contact.isGroup);
  }
  return conversations;
}
