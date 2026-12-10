import { describe, expect, it } from "vitest";
import { shouldEnableLegacyRustConversation } from "@/server/whatsapp-rust/automation";

const legacyChat = {
  accountId: "waweb_rust_pilot",
  aiEnabled: false,
  aiControlVersion: 0,
  handoffAt: null,
  contactAiPaused: false,
  isGroup: false,
  inboundTurn: true,
};

describe("recuperación de chats creados por el piloto manual", () => {
  it("activa el agente en el siguiente mensaje entrante de un chat sin control humano", () => {
    expect(shouldEnableLegacyRustConversation(legacyChat)).toBe(true);
  });

  it.each([
    { accountId: "otra_linea" },
    { aiControlVersion: 1 },
    { handoffAt: new Date() },
    { contactAiPaused: true },
    { isGroup: true },
    { inboundTurn: false },
    { aiEnabled: true },
  ])("no revierte un control o una pausa explícitos: %j", (overrides) => {
    expect(shouldEnableLegacyRustConversation({ ...legacyChat, ...overrides })).toBe(false);
  });
});
