import { describe, expect, it } from "vitest";
import {
  CONVERSATION_TAG_COLORS,
  conversationTagNameKey,
  isValidConversationTagName,
  normalizeConversationTagName,
} from "@/lib/conversation-tags";

describe("etiquetas de conversaciones", () => {
  it("recorta y compacta espacios sin cambiar el nombre visible", () => {
    expect(normalizeConversationTagName("  Pago    pendiente ")).toBe(
      "Pago pendiente"
    );
  });

  it("genera una clave que evita duplicados por mayúsculas y espacios", () => {
    expect(conversationTagNameKey("  PAGO   Pendiente ")).toBe("pago pendiente");
  });

  it("valida longitud y rechaza caracteres de control", () => {
    expect(isValidConversationTagName("VIP")).toBe(true);
    expect(isValidConversationTagName(" ")).toBe(false);
    expect(isValidConversationTagName("x".repeat(33))).toBe(false);
    expect(isValidConversationTagName("Pago\npendiente")).toBe(false);
  });

  it("usa solo colores de la paleta fija", () => {
    expect(CONVERSATION_TAG_COLORS).toEqual([
      "blue",
      "green",
      "amber",
      "red",
      "violet",
      "gray",
    ]);
  });
});
