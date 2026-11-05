import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as connect } from "@/app/api/settings/whatsapp-web/route";
import { POST as botReply } from "@/app/api/bot/messages/route";
const awayBlocked = vi.hoisted(() => vi.fn());
vi.mock("@/server/away/settings", () => ({ awayBlocksCommercial: awayBlocked }));

const state = vi.hoisted(() => ({ start: vi.fn(), persist: vi.fn(), send: vi.fn(),
  conv: { whatsappWebAccountId: "wa3", aiEnabled: true, handoffAt: null, isTest: false,
    channel: "whatsapp", isGroup: false, phone: "573001234567", waIdentity: "573001234567" } }));
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(),
  withAuth: (handler: (session: { organizationId: string }, req: Request) => Promise<Response>) =>
    (req: Request) => handler({ organizationId: "org" }, req),
}));
vi.mock("@/server/whatsapp-web/accounts", () => ({
  getWhatsappWebAccount: async () => ({ id: "wa3", phone: "573000000001" }),
  setWhatsappWebAccountAutoConnect: state.persist,
}));
vi.mock("@/server/whatsapp-web/client", () => ({ startWhatsappWeb: state.start }));
vi.mock("@/server/inbox/send", () => ({ sendText: state.send, SendError: class extends Error {} }));
vi.mock("@/server/bot/auth", () => ({ requireBotKey: () => null, resolveInstanceOrg: async () => "org" }));
vi.mock("@/lib/db", async (original) => ({
  ...await original<typeof import("@/lib/db")>(), getDb: () => ({ select: () => ({
    from: () => ({ innerJoin: () => ({ where: () => ({ limit: async () => [state.conv] }) }) }),
  }) }),
}));
beforeEach(() => { vi.clearAllMocks(); awayBlocked.mockResolvedValue(false); vi.stubEnv("WHATSAPP_WEB_SUSPENDED_ACCOUNTS", "wa3"); });
afterEach(() => vi.unstubAllEnvs());
const request = (url: string, body: unknown) => new Request(url, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

describe("suspensión aplicada también en HTTP", () => {
  it("No disponible bloquea el bot aun con la línea conectada y sin restricción", async () => {
    vi.stubEnv("WHATSAPP_WEB_SUSPENDED_ACCOUNTS", ""); vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "");
    awayBlocked.mockResolvedValue(true);
    const response = await botReply(request("http://localhost/api/bot/messages", { conversationId: "conv", text: "Precio" }));
    expect(response.status).toBe(409); expect((await response.json()).error.code).toBe("ai_paused"); expect(state.send).not.toHaveBeenCalled();
  });
  it("el modo manual permite iniciar explícitamente sin habilitar auto_connect", async () => {
    vi.stubEnv("WHATSAPP_WEB_SUSPENDED_ACCOUNTS", "");
    vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "wa3");
    state.start.mockResolvedValue({ id: "wa3", manualOnly: true, state: "starting" });
    const response = await connect(request("http://localhost/api/settings/whatsapp-web", { accountId: "wa3" }));
    expect(response.status).toBe(200);
    expect(state.persist).toHaveBeenCalledWith("org", "wa3", false);
    expect((await response.json()).account.autoConnect).toBe(false);
  });
  it("el modo manual sigue rechazando respuestas del bot después de vencer la pausa", async () => {
    vi.stubEnv("WHATSAPP_WEB_SUSPENDED_ACCOUNTS", "");
    vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "wa3");
    const response = await botReply(request("http://localhost/api/bot/messages", { conversationId: "conv", text: "Prueba" }));
    expect(response.status).toBe(409);
    expect((await response.json()).error.message).toContain("atención manual");
    expect(state.send).not.toHaveBeenCalled();
  });
  it("la reconexión directa responde 409 sin reactivar auto_connect ni abrir Chromium", async () => {
    const response = await connect(request("http://localhost/api/settings/whatsapp-web", { accountId: "wa3" }));
    expect(response.status).toBe(409);
    expect(state.persist).not.toHaveBeenCalled(); expect(state.start).not.toHaveBeenCalled();
  });
  it("una respuesta ya preparada por el bot se rechaza antes de enviar", async () => {
    const response = await botReply(request("http://localhost/api/bot/messages", { conversationId: "conv", text: "Prueba" }));
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("ai_paused");
    expect(state.send).not.toHaveBeenCalled();
  });
});
