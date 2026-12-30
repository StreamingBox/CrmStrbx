import { describe, expect, it } from "vitest";
import { citaParaRust, idMensajeRust, idNativoWhatsapp, jidParaWeb } from "@/server/whatsapp-rust/identidad";
import { whatsappRustInboundSchema } from "@/server/whatsapp-rust/inbound";

describe("migración de líneas QR", () => {
  it("conserva llaves y participantes del historial", () => {
    const id = idMensajeRust({ accountId: "waweb_abc", jid: "123456@g.us", id: "ABC123", fromMe: false, participant: "573001234567@s.whatsapp.net" });
    expect(id).toBe("web:waweb_abc:false_123456@g.us_ABC123_573001234567@c.us");
    expect(idNativoWhatsapp(id)).toBe("ABC123");
    expect(citaParaRust(id, "Hola")).toEqual({ id: "ABC123", fromMe: false, participant: "573001234567@c.us", text: "Hola" });
    expect(jidParaWeb("573001234567@s.whatsapp.net")).toBe("573001234567@c.us");
  });
  it("acepta grupos en líneas Rust de operación normal", () => {
    const input = { accountId: "waweb_abc", remoteJid: "123456@g.us", waMessageId: "ABC123",
      senderName: "Participante", timestamp: 1800000000, text: "Hola", fromMe: false };
    expect(whatsappRustInboundSchema.safeParse(input).success).toBe(true);
    expect(whatsappRustInboundSchema.safeParse({ ...input, accountId: "waweb_rust_pilot" }).success).toBe(true);
  });
  it("admite ubicaciones estructuradas y exige sus datos", () => {
    const input = { accountId: "waweb_abc", remoteJid: "573001234567@s.whatsapp.net", waMessageId: "ABC123",
      senderName: "Cliente", timestamp: 1800000000, text: null,
      media: { kind: "location", mimeType: null, fileName: null, caption: null, dataBase64: null, fetchError: null,
        payload: { latitude: 4.6, longitude: -74.1 } } };
    expect(whatsappRustInboundSchema.safeParse(input).success).toBe(true);
    expect(whatsappRustInboundSchema.safeParse({ ...input, media: { ...input.media, payload: null } }).success).toBe(false);
  });
});

