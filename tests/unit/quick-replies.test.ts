import { describe, expect, it } from "vitest";
import {
  insertQuickReplyText,
  isValidQuickReplyShortcut,
  matchQuickReplyCommand,
  normalizeQuickReplyShortcut,
} from "@/lib/quick-replies";

describe("respuestas rápidas", () => {
  it("normaliza el atajo para el comando /", () => {
    expect(normalizeQuickReplyShortcut("/Información de pago")).toBe(
      "informacion_de_pago"
    );
    expect(normalizeQuickReplyShortcut("Confirmar-pago")).toBe("confirmar-pago");
    expect(isValidQuickReplyShortcut("saludo_1")).toBe(true);
    expect(isValidQuickReplyShortcut("confirmar-pago")).toBe(true);
    expect(isValidQuickReplyShortcut("_saludo")).toBe(false);
  });

  it("detecta el comando al final del texto antes del cursor", () => {
    expect(matchQuickReplyCommand("Hola /sal", 9)).toEqual({
      start: 5,
      query: "sal",
    });
    expect(matchQuickReplyCommand("/", 1)).toEqual({ start: 0, query: "" });
    expect(matchQuickReplyCommand("texto/sa", 8)).toBeNull();
  });

  it("reemplaza solo el comando y conserva lo escrito a ambos lados", () => {
    expect(insertQuickReplyText("Hola /sal luego", 9, 5, "Saludos")).toEqual({
      text: "Hola Saludos luego",
      cursor: 12,
    });
    expect(insertQuickReplyText("/sal!", 4, 0, "Saludos").text).toBe("Saludos!");
  });
});
