import type { MessageDto } from "@/lib/types";

export const WHATSAPP_MESSAGE_EDIT_WINDOW_MS = 15 * 60_000;
export const WHATSAPP_MESSAGE_DELETE_WINDOW_MS = 48 * 60 * 60_000;

export function isWhatsappWebMessageIdForAccount(
  waMessageId: string | null | undefined,
  accountId: string
): waMessageId is string {
  return Boolean(waMessageId?.startsWith(`web:${accountId}:`));
}

/** Es una ayuda de interfaz; WhatsApp Web sigue siendo la autoridad final. */
export function canEditWhatsappWebMessage(
  message: Pick<MessageDto, "direction" | "type" | "status" | "createdAt">,
  now = Date.now()
): boolean {
  const sentAt = Date.parse(message.createdAt);
  const age = now - sentAt;
  return (
    message.direction === "out" &&
    message.type === "text" &&
    message.status !== "pending" &&
    message.status !== "failed" &&
    Number.isFinite(sentAt) &&
    age >= 0 &&
    age <= WHATSAPP_MESSAGE_EDIT_WINDOW_MS
  );
}

/** Es una ayuda de interfaz; WhatsApp Web decide al final si puede revocarlo. */
export function canDeleteWhatsappWebMessageForEveryone(
  message: Pick<MessageDto, "direction" | "type" | "status" | "createdAt">,
  now = Date.now(),
  isGroup = false
): boolean {
  const sentAt = Date.parse(message.createdAt);
  const age = now - sentAt;
  return (
    (message.direction === "out" || (isGroup && message.direction === "in")) &&
    message.type !== "revoked" &&
    message.status !== "pending" &&
    message.status !== "failed" &&
    Number.isFinite(sentAt) &&
    age >= 0 &&
    age <= WHATSAPP_MESSAGE_DELETE_WINDOW_MS
  );
}
