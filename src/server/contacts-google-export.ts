import { contactCountryFlag } from "@/lib/phone-country";

export type GoogleExportContact = {
  name: string;
  phone: string | null;
  waIdentity: string;
  channel: string;
  notes: string | null;
  clientNumber: number | null;
  isReseller?: boolean;
  resellerNumber?: number | null;
  isGroup: boolean;
  excludeFromGoogleSync?: boolean;
};

const GOOGLE_CONTACT_HEADERS = [
  "First Name",
  "Last Name",
  "File as",
  "Phone 1 - Label",
  "Phone 1 - Value",
  "Notes",
  "Custom Field 1 - Label",
  "Custom Field 1 - Value",
  "Custom Field 2 - Label",
  "Custom Field 2 - Value",
  "Custom Field 3 - Label",
  "Custom Field 3 - Value",
] as const;

function csvCell(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}
export function googleContactPhone(contact: GoogleExportContact): string {
  const candidate =
    contact.phone?.trim() ||
    (contact.channel === "whatsapp" ? contact.waIdentity.trim() : "");
  const digits = candidate.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? `+${digits}` : "";
}

function clientNumberForGoogle(value: number | null): string {
  return value === null ? "" : `Cliente #${String(value).padStart(6, "0")}`;
}

export function googleContactCrmReference(
  contact: Pick<GoogleExportContact, "clientNumber" | "isReseller" | "resellerNumber">
): string {
  if (contact.isReseller && contact.resellerNumber != null) {
    return `Revendedor ${String(contact.resellerNumber).padStart(4, "0")}`;
  }
  return clientNumberForGoogle(contact.clientNumber);
}

export function googleContactLabel(contact: GoogleExportContact): string {
  const reference = googleContactCrmReference(contact);
  if (!reference) return contact.name.trim();
  const flag = contactCountryFlag(contact.phone, contact.waIdentity);
  return [flag, reference]
    .filter(Boolean)
    .join(" ");
}

const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  messenger: "Messenger",
  tiktok: "TikTok",
};

/** CSV con los nombres de columna de la plantilla de importación de Google. */
export function googleContactsCsv(contacts: GoogleExportContact[]): string {
  const rows = contacts
    .filter((contact) => !contact.isGroup && !contact.excludeFromGoogleSync)
    .map((contact) => {
      const label = googleContactLabel(contact);
      return [
        label,
        "",
        label,
        googleContactPhone(contact) ? "Mobile" : "",
        googleContactPhone(contact),
        contact.notes,
        "Número en CRM",
        googleContactCrmReference(contact),
        "Canal de origen",
        CHANNEL_LABELS[contact.channel] ?? contact.channel,
        "Nombre original",
        contact.name.trim(),
      ]
        .map(csvCell)
        .join(",");
    });

  return [GOOGLE_CONTACT_HEADERS.map(csvCell).join(","), ...rows].join("\r\n") + "\r\n";
}
