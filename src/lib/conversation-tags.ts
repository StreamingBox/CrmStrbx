import type { ConversationTagColor } from "@/lib/types";

export const CONVERSATION_TAG_COLORS = [
  "blue",
  "green",
  "amber",
  "red",
  "violet",
  "gray",
] as const satisfies readonly ConversationTagColor[];

export function normalizeConversationTagName(value: string): string {
  return value.trim().replace(/\s+/gu, " ");
}

export function conversationTagNameKey(value: string): string {
  return normalizeConversationTagName(value).toLowerCase();
}

export function isValidConversationTagName(value: string): boolean {
  if (/[\u0000-\u001f\u007f]/u.test(value)) return false;
  const normalized = normalizeConversationTagName(value);
  const length = Array.from(normalized).length;
  return (
    length >= 1 &&
    length <= 32
  );
}

export const CONVERSATION_TAG_STYLES: Record<ConversationTagColor, string> = {
  blue: "border-info-soft bg-info-tint text-info-text",
  green: "border-success-soft bg-success-tint text-success-text",
  amber: "border-warning-soft bg-warning-tint text-warning-text",
  red: "border-danger-soft bg-danger-tint text-danger-text",
  violet: "border-brand-soft bg-brand-tint text-brand-text",
  gray: "border-border-strong bg-secondary text-text-2",
};
