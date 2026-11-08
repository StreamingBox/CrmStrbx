/** WhatsApp también pone texto en caption aunque no haya un archivo adjunto. */
export function whatsappWebMessageText(message: { body?: string; rawData?: object }): string | null {
  if (message.body?.trim()) return message.body;
  const caption = (message.rawData as { caption?: unknown } | undefined)?.caption;
  return typeof caption === "string" && caption.trim() ? caption : null;
}
