import type { RenewalOrder } from "@/lib/renewal-intent";

export type PendingAttentionItem = {
  conversationId: string; name: string; line: string | null; receivedAt: string;
  latestInboundMessageId: string; reason: "codigo" | "soporte" | "renovacion" | "venta"; preview: string; afterAway: boolean;
  unreadCount: number; reopenedAfterReview: boolean;
  automationReason?: string | null;
  renewalOrder?: RenewalOrder | null;
};
export function isClosingAcknowledgement(text: string | null): boolean {
  const value = (text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  return /^(?:(?:listo|vale|ok|ya|si) )*(?:gracias|muchas gracias|mil gracias|muchas gracias por todo|ya entre|ya pude|ya deja ver|ya funciona|entendido)(?: (?:gracias|muchas gracias|mil gracias|veci|vecina|vecino|listo)){0,2}$/.test(value);
}
export function pendingWaitLabel(receivedAt: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - new Date(receivedAt).getTime()) / 60_000));
  if (!Number.isFinite(minutes)) return "Pendiente";
  if (minutes < 1) return "Ahora";
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  return `${Math.floor(minutes / 1440)} días`;
}
