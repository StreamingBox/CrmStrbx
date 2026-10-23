import { describe, expect, it } from "vitest";
import { googleContactsCsv } from "@/server/contacts-google-export";

describe("googleContactsCsv", () => {
  it("uses Google Contacts headers and preserves the full name and CRM details", () => {
    const csv = googleContactsCsv([
      {
        name: "María del Carmen, O'Neil",
        phone: "573247700307",
        waIdentity: "573247700307",
        channel: "whatsapp",
        notes: "Cliente dice \"llamar mañana\"\nconfirmado",
        clientNumber: 36,
        isGroup: false,
      },
    ]);

    const [header, row] = csv.trimEnd().split("\r\n");
    expect(header).toContain('"First Name"');
    expect(header).toContain('"Phone 1 - Value"');
    expect(header).toContain('"Custom Field 1 - Label"');
    expect(row).toContain('"María del Carmen, O\'Neil"');
    expect(row).toContain('"+573247700307"');
    expect(row).toContain('"Cliente #000036"');
    expect(row).toContain('"Cliente dice ""llamar mañana""\nconfirmado"');
  });

  it("uses a WhatsApp identity as phone fallback and excludes group records", () => {
    const csv = googleContactsCsv([
      {
        name: "Sin teléfono guardado",
        phone: null,
        waIdentity: "573001234567",
        channel: "whatsapp",
        notes: null,
        clientNumber: null,
        isGroup: false,
      },
      {
        name: "Grupo familiar",
        phone: null,
        waIdentity: "123@g.us",
        channel: "whatsapp",
        notes: null,
        clientNumber: null,
        isGroup: true,
      },
    ]);

    expect(csv).toContain('"+573001234567"');
    expect(csv).not.toContain("Grupo familiar");
    expect(csv.trimEnd().split("\r\n")).toHaveLength(2);
  });

  it("leaves phone empty for non-phone social identities", () => {
    const csv = googleContactsCsv([
      {
        name: "Contacto social",
        phone: null,
        waIdentity: "ig:123456",
        channel: "instagram",
        notes: null,
        clientNumber: 2,
        isGroup: false,
      },
    ]);

    expect(csv).toContain('"Instagram"');
    expect(csv).toContain('"Contacto social"');
    expect(csv).not.toContain('"+123456"');
  });

  it("exports reseller-tagged contacts under their own stable number", () => {
    const csv = googleContactsCsv([
      {
        name: "PeliPup",
        phone: "573001234567",
        waIdentity: "573001234567",
        channel: "whatsapp",
        notes: null,
        clientNumber: 153,
        isReseller: true,
        resellerNumber: 1,
        isGroup: false,
      },
    ]);

    expect(csv).toContain('"🇨🇴 Revendedor 0001"');
    expect(csv).toContain('"Revendedor 0001"');
    expect(csv).not.toContain("Cliente #000153");
  });
});
