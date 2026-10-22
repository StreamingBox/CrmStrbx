import { parseInternationalContactPhone } from "@/lib/phone-country";
import { getOrCreateContactByIdentity } from "@/server/inbox/identity";

/** Guarda una tarjeta como contacto, reutilizando la ficha que ya exista. */
export async function saveWhatsappContactCard(
  organizationId: string,
  input: { name: string; phone: string }
): Promise<{ name: string; phone: string }> {
  const name = input.name.trim();
  const parsed = parseInternationalContactPhone(input.phone);
  if (!parsed) {
    throw new Error("Escribe un teléfono internacional válido con código de país");
  }

  await getOrCreateContactByIdentity(organizationId, {
    identity: parsed.phone,
    phone: parsed.phone,
    waUserId: null,
    profileName: name,
    nameSource: "manual",
  });

  return { name, phone: parsed.e164 };
}
