export type WhatsappHistoryState = "complete" | "partial" | "pending" | "limited" | "unknown";

/** Finalizar el trabajo no implica que WhatsApp haya transferido todo el chat. */
export function whatsappHistoryNotice(messagesChecked: number, historyState?: WhatsappHistoryState) {
  const count = `${messagesChecked} mensajes disponibles revisados.`;
  if (historyState === "pending") return `${count} WhatsApp aún está entregando el historial. Vuelve a actualizar en unos momentos.`;
  if (historyState === "partial") return `${count} Historial parcial: WhatsApp no entregó los mensajes anteriores a esta sesión. Pueden seguir disponibles solo en el teléfono.`;
  if (historyState === "limited") return `${count} Se alcanzó el límite de esta revisión; esto no confirma que esté todo el historial.`;
  if (historyState === "unknown") return `${count} WhatsApp no permite confirmar si falta historial anterior.`;
  return `Chat actualizado: ${messagesChecked} mensajes revisados.`;
}

/** Los avisos de cifrado y protocolo no son mensajes de la conversación. */
export function isWhatsappSystemNotice(message: { isNotification?: boolean; isPSA?: boolean; from?: string; to?: string; fromMe?: boolean; type: string; rawData?: { isPSA?: boolean } }, systemSenders: readonly string[] = []) {
  const sender = message.fromMe ? message.to : message.from;
  return message.isNotification === true || message.isPSA === true || message.rawData?.isPSA === true
    || Boolean(sender && (sender === "0@c.us" || sender === "status@broadcast" || systemSenders.includes(sender)))
    || ["notification_template", "e2e_notification", "protocol", "gp2", "notification"].includes(message.type);
}

export function hasVisibleMessageContent(message: {
  type: string; text: string | null; media?: unknown; error?: string | null;
  replyToMessageId?: string | null; replyToText?: string | null;
}) {
  return message.type !== "text" || Boolean(message.text?.trim() || message.media || message.error
    || message.replyToMessageId || message.replyToText);
}
