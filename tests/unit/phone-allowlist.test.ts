import { describe, expect, it } from "vitest";
import {
  destinoPermitidoParaAutoRespuesta,
  numerosPermitidosParaAutoRespuesta,
} from "@/server/dispatch/phone-allowlist";

const destino = {
  channel: "whatsapp",
  phone: "+57 300 000 0001",
  waIdentity: "573000000001@c.us",
  isGroup: false,
};

describe("lista de teléfonos del agente", () => {
  it("sin lista admite chats individuales de WhatsApp en todas las líneas", () => {
    expect(numerosPermitidosParaAutoRespuesta(undefined)).toBeNull();
    expect(destinoPermitidoParaAutoRespuesta(destino, undefined)).toBe(true);
    expect(destinoPermitidoParaAutoRespuesta({ ...destino, isGroup: true }, undefined)).toBe(false);
    expect(destinoPermitidoParaAutoRespuesta({ ...destino, channel: "messenger" }, undefined)).toBe(false);
  });

  it("normaliza E.164 y deduplica los teléfonos configurados", () => {
    expect(numerosPermitidosParaAutoRespuesta("+57 300-000-0001,573000000001"))
      .toEqual(["573000000001"]);
    expect(destinoPermitidoParaAutoRespuesta(destino, "+57 300-000-0001")).toBe(true);
  });

  it("permite el número de la identidad si el campo teléfono está vacío", () => {
    expect(destinoPermitidoParaAutoRespuesta(
      { ...destino, phone: null },
      "573000000001"
    )).toBe(true);
  });

  it("no despacha a otros números, canales, grupos, BSUID ni listas inválidas", () => {
    expect(destinoPermitidoParaAutoRespuesta(destino, "573001112233")).toBe(false);
    expect(destinoPermitidoParaAutoRespuesta({ ...destino, channel: "messenger" }, "573000000001")).toBe(false);
    expect(destinoPermitidoParaAutoRespuesta({ ...destino, isGroup: true }, "573000000001")).toBe(false);
    expect(destinoPermitidoParaAutoRespuesta({ ...destino, phone: null, waIdentity: "bsuid:573000000001" }, "573000000001")).toBe(false);
    expect(destinoPermitidoParaAutoRespuesta(destino, "número-no-válido")).toBe(false);
  });
});
