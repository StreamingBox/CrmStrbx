import type { Channel } from "@/lib/channels";
import { usesWhatsappWeb } from "@/server/whatsapp/transport";
import {
  isWindowOpen,
  windowExpiresAt,
  windowRemainingMs,
} from "@/server/inbox/window";
import { windowMsFor } from "@/server/channels/capabilities";

/** La regla de 24 h pertenece a WhatsApp Cloud API, no al transporte QR. */
export function conversationWindowPolicy(
  channel: Channel,
  lastInboundAt: Date | null,
  now: Date = new Date()
) {
  const applies = !(channel === "whatsapp" && usesWhatsappWeb());
  const duration = windowMsFor(channel);

  return {
    applies,
    open: !applies || isWindowOpen(lastInboundAt, now, duration),
    remainingMs: applies
      ? windowRemainingMs(lastInboundAt, now, duration)
      : Number.MAX_SAFE_INTEGER,
    expiresAt: applies ? windowExpiresAt(lastInboundAt, duration) : null,
  };
}
