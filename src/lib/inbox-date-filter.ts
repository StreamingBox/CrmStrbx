import { isIsoDate } from "@/lib/time/calendar";
import { addDaysISO, todayInTz, zonedWallClockToUtc } from "@/lib/time/slots";

export const INBOX_DATE_TIMEZONE = "America/Bogota";

export function todayInInbox(now = new Date()): string {
  return todayInTz(now, INBOX_DATE_TIMEZONE);
}

/** Día civil de Colombia: inicio incluido y medianoche siguiente excluida. */
export function inboxDateBounds(date: string): { start: Date; end: Date } | null {
  if (!isIsoDate(date)) return null;
  const start = zonedWallClockToUtc(date, "00:00", INBOX_DATE_TIMEZONE);
  const end = zonedWallClockToUtc(addDaysISO(date, 1), "00:00", INBOX_DATE_TIMEZONE);
  if (!start || !end || end <= start) return null;
  return { start, end };
}

/** El servidor resuelve el historial; el último entrante incorpora chats nuevos en vivo. */
export function filterConversationsByInboundDate<T extends {
  id: string; contact: { isGroup: boolean }; lastInboundAt: string | null;
}>(conversations: T[], date: string | null, matchingIds: readonly string[]): T[] {
  if (!date) return conversations;
  const range = inboxDateBounds(date);
  if (!range) return [];
  const ids = new Set(matchingIds);
  return conversations.filter((conversation) => {
    if (conversation.contact.isGroup) return false;
    const receivedAt = Date.parse(conversation.lastInboundAt ?? "");
    return ids.has(conversation.id) || (receivedAt >= range.start.getTime() && receivedAt < range.end.getTime());
  });
}
