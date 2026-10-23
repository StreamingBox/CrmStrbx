import { describe, expect, it } from "vitest";
import {
  canEditWhatsappWebMessage,
  isWhatsappWebMessageIdForAccount,
  WHATSAPP_MESSAGE_EDIT_WINDOW_MS,
} from "@/lib/whatsapp-message-actions";

const now = Date.parse("2026-10-23T12:00:00.000Z");
const message = {
  direction: "out" as const,
  type: "text",
  status: "sent" as const,
  createdAt: new Date(now - 60_000).toISOString(),
};

describe("acciones de mensajes WhatsApp Web", () => {
  it("permite editar texto saliente dentro de la ventana de WhatsApp", () => {
    expect(canEditWhatsappWebMessage(message, now)).toBe(true);
  });

  it("oculta edición para entrantes, multimedia, pendientes y mensajes vencidos", () => {
    expect(canEditWhatsappWebMessage({ ...message, direction: "in" }, now)).toBe(false);
    expect(canEditWhatsappWebMessage({ ...message, type: "image" }, now)).toBe(false);
    expect(canEditWhatsappWebMessage({ ...message, status: "pending" }, now)).toBe(false);
    expect(canEditWhatsappWebMessage({
      ...message,
      createdAt: new Date(now - WHATSAPP_MESSAGE_EDIT_WINDOW_MS - 1).toISOString(),
    }, now)).toBe(false);
  });

  it("vincula cada ID de WhatsApp Web a una sola sesión QR", () => {
    expect(isWhatsappWebMessageIdForAccount("web:linea-a:msg_1", "linea-a")).toBe(true);
    expect(isWhatsappWebMessageIdForAccount("web:linea-b:msg_1", "linea-a")).toBe(false);
    expect(isWhatsappWebMessageIdForAccount(null, "linea-a")).toBe(false);
  });
});
