import type { Channel } from "@/lib/channels";

type WhatsappDeliveryAddressInput = {
  channel: Channel;
  isGroup: boolean;
  phone: string | null;
  waIdentity: string;
  waUserId: string | null;
};

/** Determina si una conversación WhatsApp tiene un destino utilizable. */
export function whatsappDeliveryAddressAvailable(
  contact: WhatsappDeliveryAddressInput,
  transport: "meta" | "web"
): boolean {
  if (contact.channel !== "whatsapp" || contact.isGroup) return false;
  if (contact.phone?.trim()) return true;

  if (transport === "meta") return Boolean(contact.waUserId?.trim());

  const identity = contact.waIdentity.trim();
  if (identity.endsWith("@lid") || identity.endsWith("@c.us")) return true;
  if (!/^\+?[\d\s().-]+$/.test(identity)) return false;
  const digits = identity.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}
