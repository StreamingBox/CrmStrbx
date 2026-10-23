import { describe, expect, it } from "vitest";
import { parseWhatsAppText } from "@/lib/whatsapp-format";

describe("formato de texto de WhatsApp", () => {
  it("interpreta negrita con uno o dos asteriscos", () => {
    expect(parseWhatsAppText("Hola *cliente* y **equipo**")).toEqual([
      { type: "text", text: "Hola " },
      { type: "bold", children: [{ type: "text", text: "cliente" }] },
      { type: "text", text: " y " },
      { type: "bold", children: [{ type: "text", text: "equipo" }] },
    ]);
  });

  it("interpreta cursiva, tachado, código y formatos anidados", () => {
    expect(parseWhatsAppText("_cursiva_ ~tachado~ ```código``` *_ambos_*")).toEqual([
      { type: "italic", children: [{ type: "text", text: "cursiva" }] },
      { type: "text", text: " " },
      { type: "strike", children: [{ type: "text", text: "tachado" }] },
      { type: "text", text: " " },
      { type: "monospace", children: [{ type: "text", text: "código" }] },
      { type: "text", text: " " },
      {
        type: "bold",
        children: [{ type: "italic", children: [{ type: "text", text: "ambos" }] }],
      },
    ]);
  });

  it("conserva delimitadores incompletos y guiones bajos de identificadores", () => {
    expect(parseWhatsAppText("pendiente *sin cerrar y nombre_de_campo")).toEqual([
      { type: "text", text: "pendiente *sin cerrar y nombre_de_campo" },
    ]);
  });

  it("formatea la frase recibida en el ejemplo sin modificar el correo", () => {
    expect(parseWhatsAppText("ivan@example.com *se dio saldo*")).toEqual([
      { type: "text", text: "ivan@example.com " },
      { type: "bold", children: [{ type: "text", text: "se dio saldo" }] },
    ]);
  });

  it("convierte URL HTTP y HTTPS en enlaces y conserva la puntuación final", () => {
    expect(parseWhatsAppText("Consulta https://strbx.com.co/s/abc123, y (http://example.com/a)." )).toEqual([
      { type: "text", text: "Consulta " },
      { type: "link", text: "https://strbx.com.co/s/abc123", href: "https://strbx.com.co/s/abc123" },
      { type: "text", text: ", y (" },
      { type: "link", text: "http://example.com/a", href: "http://example.com/a" },
      { type: "text", text: ")." },
    ]);
  });

  it("no crea enlaces para esquemas inseguros ni URL con credenciales", () => {
    expect(parseWhatsAppText("javascript:alert(1) https://usuario:clave@example.com/privado")).toEqual([
      { type: "text", text: "javascript:alert(1) https://usuario:clave@example.com/privado" },
    ]);
  });

  it("no interpreta formato de WhatsApp dentro de una URL", () => {
    expect(parseWhatsAppText("https://example.com/?value=_texto_" )).toEqual([
      { type: "link", text: "https://example.com/?value=_texto_", href: "https://example.com/?value=_texto_" },
    ]);
  });
});
