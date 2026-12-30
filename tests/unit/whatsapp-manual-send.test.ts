import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendText } from "@/server/inbox/send";

const state = vi.hoisted(() => ({ rows: [] as unknown[][], inserts: [] as unknown[], send: vi.fn(), rustSend: vi.fn() }));
const availability = vi.hoisted(() => vi.fn());
vi.mock("@/server/away/settings", () => ({ getAwaySettings: availability }));
vi.mock("@/server/whatsapp-web/client", () => ({ sendWhatsappWebText: state.send }));
vi.mock("@/server/whatsapp-rust/client", () => ({
  sendWhatsappRustText: state.rustSend,
  whatsappRustEnabled: () => true,
}));
vi.mock("@/server/inbox/ingest", () => ({ serializeMessage: (message: unknown) => message }));
vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));
vi.mock("@/server/dispatch/audit", () => ({ auditAutomation: vi.fn(), takeHumanControl: vi.fn(), automationState: async () => ({ reason: null }), automationToken: async () => "0:0" }));
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  const chain = () => {
    const result: Record<string, unknown> = {};
    for (const method of ["from", "innerJoin", "where"]) result[method] = () => result;
    result.limit = async () => state.rows.shift() ?? [];
    return result;
  };
  return { ...actual, getDb: () => ({ select: chain,
    insert: () => ({ values: async (row: unknown) => { state.inserts.push(row); } }),
    update: () => ({ set: () => ({ where: async () => [{ affectedRows: 1 }] }) }),
  }) };
});

function target(overrides: { lastInboundAt?: Date | null; isGroup?: boolean; accountId?: string; accountPhone?: string; accountConnector?: "web" | "rust"; phone?: string | null; waIdentity?: string } = {}) {
  const id = overrides.accountId ?? "wa3";
  state.rows.push([{
    conversation: { id: "cv", organizationId: "org", channel: "whatsapp", isTest: false,
      whatsappWebAccountId: id, lastInboundAt: overrides.lastInboundAt === undefined ? new Date() : overrides.lastInboundAt },
    contact: { id: "ct", isGroup: !!overrides.isGroup, phone: overrides.isGroup ? null : overrides.phone === undefined ? "573001234567" : overrides.phone,
      waIdentity: overrides.isGroup ? "120363012345678901@g.us" : overrides.waIdentity ?? "573001234567" },
  }], [{ id, phone: overrides.accountPhone ?? "573247708187", connector: overrides.accountConnector ?? "web" }], [{ id: "msg_sent" }]);
}
beforeEach(() => {
  availability.mockReset().mockResolvedValue({ enabled: false, activationId: null, activatedAt: null, resumedAt: null });
  vi.stubEnv("WHATSAPP_TRANSPORT", "web");
  vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "wa3,573247708187");
  state.rows = []; state.inserts = []; state.send.mockReset().mockResolvedValue("web:wa3:true_chat_msg"); state.rustSend.mockReset().mockResolvedValue("rust:msg");
});
afterEach(() => vi.unstubAllEnvs());

describe("puerta real de envío en atención manual", () => {
  it("responde al LID recibido aunque tenga teléfono argentino, por la línea original", async () => {
    target({ accountId: "principal", accountPhone: "573247700307", phone: "5491122334455", waIdentity: "27947973005491@lid" });
    await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Pago" })).resolves.toEqual({ messageId: "msg_sent" });
    expect(state.send).toHaveBeenCalledExactlyOnceWith("principal", "27947973005491@lid", "Pago");
  });
  it("conserva el 9 de Argentina cuando el chat QR solo tiene teléfono", async () => {
    target({ phone: "5491122334455", waIdentity: "5491122334455" });
    await sendText({ organizationId: "org", conversationId: "cv", text: "Hola" });
    expect(state.send).toHaveBeenCalledExactlyOnceWith("wa3", "5491122334455", "Hola");
  });
  it("conserva el JID telefónico exacto de la conversación QR", async () => {
    target({ phone: "5491122334455", waIdentity: "5491122334455@c.us" });
    await sendText({ organizationId: "org", conversationId: "cv", text: "Hola" });
    expect(state.send).toHaveBeenCalledExactlyOnceWith("wa3", "5491122334455@c.us", "Hola");
  });
  it("No disponible frena respuestas comerciales ya preparadas", async () => {
    availability.mockResolvedValue({ enabled: true, activationId: "away_current", activatedAt: new Date(), resumedAt: null });
    target({ accountId: "wa2", accountPhone: "573152485340" });
    await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Precio", aiGenerated: true })).rejects.toMatchObject({ code: "message_limit" });
    expect(state.send).not.toHaveBeenCalled();
  });
  it("admite el aviso solo con su activación vigente", async () => {
    availability.mockResolvedValue({ enabled: true, activationId: "away_current", activatedAt: new Date(), resumedAt: null });
    target({ accountId: "wa2", accountPhone: "573152485340" });
    await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Aviso", aiGenerated: true, origin: "template", awayActivationId: "away_current" })).resolves.toMatchObject({ messageId: "msg_sent" });
    expect(state.send).toHaveBeenCalledOnce();
  });
  it("volver a disponible cancela un aviso en preparación", async () => {
    target({ accountId: "wa2", accountPhone: "573152485340" });
    await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Aviso", aiGenerated: true, awayActivationId: "away_old" })).rejects.toMatchObject({ code: "message_limit" });
    expect(state.send).not.toHaveBeenCalled();
  });
  it("admite la respuesta de una persona y la conserva como operador", async () => {
    target();
    await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Hola" })).resolves.toEqual({ messageId: "msg_sent" });
    expect(state.send).toHaveBeenCalledWith("wa3", "573001234567", "Hola");
    expect(state.inserts[0]).toMatchObject({ aiGenerated: false, origin: "operator" });
  });
  it("responde por la misma línea Rust aunque el transporte global sea Meta", async () => {
    vi.stubEnv("WHATSAPP_TRANSPORT", "meta");
    target({ accountId: "waweb_rust_pilot", accountPhone: "573247760836", accountConnector: "rust" });
    await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Hola" })).resolves.toEqual({ messageId: "msg_sent" });
    expect(state.rustSend).toHaveBeenCalledExactlyOnceWith({ accountId: "waweb_rust_pilot", recipient: "573001234567", text: "Hola" });
    expect(state.send).not.toHaveBeenCalled();
    expect(state.inserts[0]).toMatchObject({ aiGenerated: false, origin: "operator" });
  });
  it.each([{ aiGenerated: true }, { automated: true }, { origin: "template" as const }])(
    "permite las automatizaciones del piloto Rust (%j)", async (flags) => {
      target({ accountId: "waweb_rust_pilot", accountPhone: "573247760836", accountConnector: "rust" });
      await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Automático", ...flags })).resolves.toEqual({ messageId: "msg_sent" });
      expect(state.rustSend).toHaveBeenCalledOnce();
    });
  it("conserva el modo manual si la cuenta Rust está expresamente protegida", async () => {
    vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "waweb_rust_pilot");
    target({ accountId: "waweb_rust_pilot", accountPhone: "573247760836", accountConnector: "rust" });
    await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Automático", aiGenerated: true })).rejects.toMatchObject({ code: "message_limit" });
    expect(state.rustSend).not.toHaveBeenCalled();
  });
  it.each([{ aiGenerated: true }, { automated: true }, { origin: "template" as const }])(
    "rechaza tareas automáticas antes de emitir o guardar un saliente (%j)", async (flags) => {
      target();
      await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Automático", ...flags })).rejects.toMatchObject({ code: "message_limit" });
      expect(state.send).not.toHaveBeenCalled(); expect(state.inserts).toEqual([]);
    });
  it.each([{ lastInboundAt: null }, { isGroup: true }])("no inicia chats ni envía a grupos (%j)", async (flags) => {
    target(flags);
    await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Hola" })).rejects.toMatchObject({ code: "message_limit" });
    expect(state.send).not.toHaveBeenCalled();
  });
  it("permite responder a grupos recibidos por la línea sin Chromium", async () => {
    target({ accountId: "waweb_rust_pilot", accountPhone: "573247760836", accountConnector: "rust", isGroup: true });
    await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Hola" })).resolves.toEqual({ messageId: "msg_sent" });
    expect(state.rustSend).toHaveBeenCalledOnce();
    expect(state.send).not.toHaveBeenCalled();
  });
  it("la guarda también reconoce la línea por su teléfono si cambia el ID", async () => {
    target({ accountId: "otro_id" });
    await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Bot", aiGenerated: true })).rejects.toMatchObject({ code: "message_limit" });
    expect(state.send).not.toHaveBeenCalled();
  });
  it("conserva el envío automático de las otras líneas", async () => {
    target({ accountId: "wa2", accountPhone: "573152485340" });
    await expect(sendText({ organizationId: "org", conversationId: "cv", text: "Hola", aiGenerated: true })).resolves.toEqual({ messageId: "msg_sent" });
    expect(state.send).toHaveBeenCalledOnce();
  });
});
