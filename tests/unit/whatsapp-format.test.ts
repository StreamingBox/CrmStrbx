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
});
