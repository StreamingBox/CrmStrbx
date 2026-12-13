import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/bot/messages/route";
const state = vi.hoisted(() => ({ queue: [] as unknown[][], send: vi.fn(), paused: false, updating: false, updateValues: [] as unknown[] }));
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  const builder: Record<string, unknown> = {};
  for (const key of ["select", "from", "innerJoin", "where", "orderBy", "limit"]) builder[key] = () => builder;
  builder.update = () => { state.updating = true; return builder; };
  builder.set = (values: unknown) => { state.updateValues.push(values); return builder; };
  builder.then = (resolve: (rows: unknown) => void) => {
    if (state.updating) { state.updating = false; return resolve([{ affectedRows: 1 }]); }
    return resolve(state.queue.shift() ?? []);
  };
  return { ...actual, getDb: () => builder };
});
vi.mock("@/server/bot/auth", () => ({ requireBotKey: () => null, resolveInstanceOrg: async () => "org" }));
vi.mock("@/server/away/settings", () => ({ awayBlocksCommercial: async () => false }));
vi.mock("@/server/bot/support-intent", () => ({ pausarPorSoporteDeCuenta: async () => false }));
vi.mock("@/server/dispatch/phone-allowlist", () => ({ destinoPermitidoParaAutoRespuesta: () => true }));
vi.mock("@/server/inbox/send", () => ({ sendText: state.send, SendError: class extends Error {} }));
vi.mock("@/server/dispatch/audit", () => ({ auditAutomation: vi.fn(), automationToken: async () => "0:3" }));
vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-06T23:00:00Z"));
  vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", ""); vi.stubEnv("WHATSAPP_WEB_SUSPENDED_ACCOUNTS", "");
  state.queue = [[{ whatsappWebAccountId: "wa2", aiEnabled: true, handoffAt: null, isTest: false, channel: "whatsapp", isGroup: false }],
    [{ direction: "in", text: "Qué precio tiene Disney?" }, { direction: "in", text: "Buenas tardes" }], []];
  state.updating = false; state.updateValues = [];
  state.send.mockReset().mockResolvedValue({ messageId: "sent" });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const request = (text: string) => new Request("http://localhost/api/bot/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ conversationId: "cv", text }) });
describe("409 de saludo obsoleto sin entrega ficticia", () => {
  it("descarta una respuesta si el contexto cambió mientras se preparaba", async () => {
    const response = await POST(new Request("http://localhost/api/bot/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ conversationId: "cv", text: "Oferta", contextToken: "0:2" }) }));
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("reply_superseded");
    expect(state.send).not.toHaveBeenCalled();
  });
  it("cancela la pregunta si otro entrante ya nombra la plataforma", async () => {
    const response = await POST(request("Hola ¿En qué plataforma tienes interés?"));
    expect(response.status).toBe(409); expect((await response.json()).error.code).toBe("reply_superseded");
    expect(state.send).not.toHaveBeenCalled();
  });
  it("permite después la oferta y le añade un único saludo horario", async () => {
    const response = await POST(request("Claro que sí, tiene un valor de 12.000."));
    expect(response.status).toBe(200);
    expect(state.send).toHaveBeenCalledWith(expect.objectContaining({ text: "¡Buenas tardes! Claro que sí, tiene un valor de 12.000.", aiGenerated: true }));
  });
  it("la atención manual conserva prioridad sobre la cancelación de saludo", async () => {
    vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "wa2");
    const response = await POST(request("Hola ¿En qué plataforma tienes interés?"));
    expect(response.status).toBe(409); expect((await response.json()).error.code).toBe("ai_paused"); expect(state.send).not.toHaveBeenCalled();
  });
  it.each([
    "Te paso con el dueño para resolver tu acceso.",
    "/proceso",
    "Antes de seguir, quiero corregir mi mensaje anterior: no puedo confirmar ese precio ni la garantía de Netflix, así que no los tomes como válidos por ahora. Por aquí no puedo darte el proceso de compra.",
  ])("retiene texto interno (%s) y pausa la IA sin enviarlo", async (text) => {
    state.queue = [[{ whatsappWebAccountId: "wa2", aiEnabled: true, handoffAt: null, isTest: false, channel: "whatsapp", isGroup: false }]];
    const response = await POST(request(text));
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("ai_paused");
    expect(state.send).not.toHaveBeenCalled();
    expect(state.updateValues).toContainEqual(expect.objectContaining({ aiEnabled: false, handoffReason: "modelo" }));
  });
});
