import { describe, expect, it } from "vitest";
import {
  canAutoRespondInWhatsappChat,
  filterConversationsByKind,
  isWhatsappGroupJid,
  whatsappGroupName,
  whatsappWebGroupRecipient,
} from "@/lib/whatsapp-groups";

describe("grupos de WhatsApp Web", () => {
  it("reconoce únicamente JID de grupo", () => {
    expect(isWhatsappGroupJid("120363012345678901@g.us")).toBe(true);
    expect(isWhatsappGroupJid("573001234567@c.us")).toBe(false);
    expect(isWhatsappGroupJid("9876543210@lid")).toBe(false);
  });

  it("bloquea respuestas automáticas solo en grupos", () => {
    expect(canAutoRespondInWhatsappChat(true)).toBe(false);
    expect(canAutoRespondInWhatsappChat(false)).toBe(true);
  });

  it("conserva el JID grupal exacto como destino y rechaza uno inválido", () => {
    const jid = "120363012345678901@g.us";
    expect(whatsappWebGroupRecipient(true, jid)).toBe(jid);
    expect(whatsappWebGroupRecipient(true, "573001234567@c.us")).toBeNull();
    expect(whatsappWebGroupRecipient(false, jid)).toBeNull();
  });

  it("usa el título de WhatsApp y tiene un respaldo legible", () => {
    expect(whatsappGroupName(" Amigos ", "120@g.us")).toBe("Amigos");
    expect(whatsappGroupName("  ", "120@g.us")).toBe("Grupo 120");
  });

  it("separa los grupos de los chats individuales sin alterar Todas", () => {
    const items = [
      { id: "dm", contact: { isGroup: false } },
      { id: "group", contact: { isGroup: true } },
    ];
    expect(filterConversationsByKind(items, "chats").map((item) => item.id)).toEqual(["dm"]);
    expect(filterConversationsByKind(items, "groups").map((item) => item.id)).toEqual(["group"]);
    expect(filterConversationsByKind(items, "all")).toBe(items);
  });
});
