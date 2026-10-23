import { describe, expect, it } from "vitest";
import { filterInboxConversations } from "@/lib/inbox-filters";

const conversations = [
  { id: "chat-read", contact: { isGroup: false }, unreadCount: 0, tags: [{ id: "vip" }] },
  { id: "chat-unread", contact: { isGroup: false }, unreadCount: 2, tags: [{ id: "reseller" }] },
  { id: "group-read", contact: { isGroup: true }, unreadCount: 0, tags: [{ id: "vip" }] },
  { id: "group-unread", contact: { isGroup: true }, unreadCount: 1, tags: [] },
];

describe("filtros combinables de la bandeja", () => {
  it("muestra chats no leídos al combinar Chats y No leídas", () => {
    expect(filterInboxConversations(conversations, "chats", true).map((item) => item.id)).toEqual([
      "chat-unread",
    ]);
  });

  it("muestra grupos no leídos al combinar Grupos y No leídas", () => {
    expect(filterInboxConversations(conversations, "groups", true).map((item) => item.id)).toEqual([
      "group-unread",
    ]);
  });

  it("mantiene el filtro por tipo aunque se muestren todos los no leídos", () => {
    expect(filterInboxConversations(conversations, "all", true).map((item) => item.id)).toEqual([
      "chat-unread",
      "group-unread",
    ]);
  });

  it("sin activar No leídas conserva leídas y no leídas del tipo elegido", () => {
    expect(filterInboxConversations(conversations, "groups", false).map((item) => item.id)).toEqual([
      "group-read",
      "group-unread",
    ]);
  });

  it("combina etiqueta, tipo y no leídas; con varias etiquetas acepta cualquiera", () => {
    expect(filterInboxConversations(conversations, "chats", true, ["vip", "reseller"]).map((item) => item.id)).toEqual([
      "chat-unread",
    ]);
  });

  it("no altera los resultados cuando no hay etiquetas seleccionadas", () => {
    expect(filterInboxConversations(conversations, "all", false, []).map((item) => item.id)).toEqual([
      "chat-read",
      "chat-unread",
      "group-read",
      "group-unread",
    ]);
  });
});
