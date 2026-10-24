import { parsePhoneNumberFromString } from "libphonenumber-js";
import { normalizeMx } from "@/lib/meta/client";

function emojiFlag(country: string | undefined): string | null {
  if (!country || !/^[A-Z]{2}$/.test(country)) return null;
  return [...country]
    .map((letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)))
    .join("");
}

/** Lee un teléfono internacional; el país sale del prefijo del propio número. */
export function parseInternationalContactPhone(raw: string): {
  phone: string;
  e164: string;
  countryFlag: string | null;
} | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  const normalized = normalizeMx(digits);
  const parsed = parsePhoneNumberFromString(`+${normalized}`);
  if (!parsed?.isValid()) return null;
  return {
    phone: normalizeMx(parsed.number.replace(/\D/g, "")),
    e164: parsed.number,
    countryFlag: emojiFlag(parsed.country),
  };
}

export function phoneCountryFlag(phone: string | null): string | null {
  if (!phone) return null;
  return parseInternationalContactPhone(phone)?.countryFlag ?? null;
}

/**
 * Obtiene la bandera del número conocido del contacto. WhatsApp añade un JID
 * (`@c.us`) al identificador telefónico, pero eso no debe ocultar el teléfono
 * que ya tenemos guardado. Si falta el campo `phone`, solo se recuperan JID
 * numéricos de teléfono; los LID no revelan un país y no se deben adivinar.
 */
export function contactCountryFlag(
  phone: string | null,
  identity: string | null
): string | null {
  const storedPhoneFlag = phoneCountryFlag(phone);
  if (storedPhoneFlag) return storedPhoneFlag;

  if (!identity) return null;
  const match = /^(\d{7,15})@(c\.us|s\.whatsapp\.net)$/.exec(identity);
  return match ? phoneCountryFlag(match[1]!) : null;
}
