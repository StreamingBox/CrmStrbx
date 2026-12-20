import { describe, expect, it } from "vitest";
import { whatsappRustInboundSchema } from "@/server/whatsapp-rust/inbound";

const base = {
  accountId: "waweb_rust_pilot",
  remoteJid: "573001234567@s.whatsapp.net",
  waMessageId: "wamid.rust-1",
  senderName: "Cliente",
  timestamp: 1_797_000_000,
  text: null,
};

describe("ingesta de archivos del piloto WhatsApp Rust", () => {
  it("acepta una identidad LID sin confundirla con un teléfono", () => {
    expect(whatsappRustInboundSchema.parse({
      ...base, remoteJid: "123456789012345@lid", text: "Hola",
    }).remoteJid).toBe("123456789012345@lid");
    expect(whatsappRustInboundSchema.safeParse({
      ...base, remoteJid: "123456789012345@lid", phone: "573001234567", text: "Hola",
    }).success).toBe(true);
    expect(whatsappRustInboundSchema.safeParse({
      ...base, remoteJid: "123456789@g.us", text: "Hola",
    }).success).toBe(false);
  });
  it("acepta el mensaje de texto del conector anterior durante la actualización", () => {
    expect(whatsappRustInboundSchema.parse({ ...base, text: "Hola" }).media).toBeNull();
  });
  it("acepta una imagen y conserva la caption y el archivo codificado", () => {
    const parsed = whatsappRustInboundSchema.parse({
      ...base,
      media: {
        kind: "image",
        mimeType: "image/jpeg",
        fileName: null,
        caption: "Mira este error",
        dataBase64: "AQ==",
        fetchError: null,
      },
    });
    expect(parsed.media?.kind).toBe("image");
    expect(parsed.media?.caption).toBe("Mira este error");
  });

  it("acepta documentos visibles con motivo si WhatsApp no entregó el binario", () => {
    expect(() => whatsappRustInboundSchema.parse({
      ...base,
      media: {
        kind: "document",
        mimeType: "application/pdf",
        fileName: "factura.pdf",
        caption: null,
        dataBase64: null,
        fetchError: "No se pudo descargar el archivo desde WhatsApp.",
      },
    })).not.toThrow();
  });

  it("rechaza mensajes vacíos, base64 inválido y binarios mayores a 16 MiB", () => {
    expect(whatsappRustInboundSchema.safeParse({ ...base, media: null }).success).toBe(false);
    expect(whatsappRustInboundSchema.safeParse({
      ...base,
      media: {
        kind: "image", mimeType: "image/jpeg", fileName: null, caption: null,
        dataBase64: "esto no es base64", fetchError: null,
      },
    }).success).toBe(false);
    const demasiadosBytes = Buffer.alloc(16 * 1024 * 1024 + 1).toString("base64");
    expect(whatsappRustInboundSchema.safeParse({
      ...base,
      media: {
        kind: "image", mimeType: "image/jpeg", fileName: null, caption: null,
        dataBase64: demasiadosBytes, fetchError: null,
      },
    }).success).toBe(false);
  });
});
