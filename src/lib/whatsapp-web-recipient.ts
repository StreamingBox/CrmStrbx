import { normalizeMx } from "@/lib/meta/normalize";

/** QR responde a la identidad recibida; las conversiones de Cloud API no aplican. */
export function whatsappWebIndividualRecipient(contact: {
  phone: string | null;
  waIdentity: string;
}): string | null {
  const identity = contact.waIdentity.trim();
  if (/^\d+@(lid|c\.us)$/.test(identity)) return identity;

  const phone = contact.phone?.trim() || identity;
  if (!/^\+?[\d\s().-]+$/.test(phone)) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? normalizeMx(digits) : null;
}
