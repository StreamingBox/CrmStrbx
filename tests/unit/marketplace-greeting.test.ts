import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canSendMarketplaceGreeting, isMarketplaceOpening, type GreetingContext } from "@/lib/marketplace-greeting";
import { deliverMarketplaceGreeting } from "@/server/marketplace-greeting/worker";
import { SendError } from "@/server/inbox/send";
import type { schema } from "@/lib/db";
const availability = vi.hoisted(() => vi.fn());
vi.mock("@/server/away/settings", () => ({ getAwaySettings: availability }));

const state = vi.hoisted(() => ({ enabled: true, web: true, context: vi.fn(), text: vi.fn(), send: vi.fn(), patches: [] as Record<string, unknown>[] }));
vi.mock("@/server/marketplace-greeting/repository", () => ({ greetingContext: state.context }));
vi.mock("@/server/marketplace-greeting/settings", () => ({ marketplaceGreetingEnabled: () => state.enabled, marketplaceGreetingText: state.text }));
vi.mock("@/server/whatsapp/transport", () => ({ usesWhatsappWeb: () => state.web }));
vi.mock("@/server/inbox/send", () => ({ sendText: state.send, SendError: class extends Error {
  messageId?: string;
  constructor(readonly code: string, message: string) { super(message); }
} }));
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  return { ...actual, getDb: () => ({ update: () => ({ set: (patch: Record<string, unknown>) => {
    state.patches.push(patch); return { where: async () => [{ affectedRows: 1 }] };
  } }) }) };
});

const opening = "Hola. ¿Sigue estando disponible?\nhttps://www.facebook.com/marketplace/item/1426771149038384/";
const now = new Date("2026-10-25T04:00:00Z");
function context(overrides: Partial<GreetingContext> = {}): GreetingContext {
  return { channel: "whatsapp", isGroup: false, isTest: false, aiEnabled: true, aiPaused: false, handoffAt: null,
    lineId: "waweb_original", hasOutbound: false,
    firstMessage: { id: "msg_initial", direction: "in", type: "text", text: opening, timestamp: now }, ...overrides };
}
function job(): typeof schema.marketplaceGreeting.$inferSelect {
  return { conversationId: "cv_one", organizationId: "org_one", inboundMessageId: "msg_initial", sourceWhatsappWebAccountId: "waweb_original",
    status: "sending", attempts: 1, nextAttemptAt: now, leaseUntil: new Date(now.getTime()+120_000), outgoingMessageId: null,
    lastError: null, createdAt: now, updatedAt: now };
}
beforeEach(() => {
  availability.mockReset().mockResolvedValue({ enabled: false });
  vi.useFakeTimers(); vi.setSystemTime(now);
  state.enabled = true; state.web = true; state.patches = [];
  state.context.mockReset().mockResolvedValue(context());
  state.text.mockReset().mockResolvedValue("Hola\n¿En que plataforma tienes interés?");
  state.send.mockReset().mockResolvedValue({ messageId: "msg_saludo" });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("consulta inicial con enlace de Marketplace", () => {
  it("en atención manual tampoco envía el saludo aunque ya no haya suspensión de conexión", async () => {
    vi.stubEnv("WHATSAPP_WEB_SUSPENDED_ACCOUNTS", "");
    vi.stubEnv("WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS", "waweb_original");
    await deliverMarketplaceGreeting(job());
    expect(state.send).not.toHaveBeenCalled();
    expect(state.patches.at(-1)).toMatchObject({ status: "skipped", lastError: expect.stringContaining("atención manual") });
  });
  it("descarta el saludo pendiente de una línea suspendida sin enviar ni consultar la respuesta", async () => {
    vi.stubEnv("WHATSAPP_WEB_SUSPENDED_ACCOUNTS", "waweb_original");
    await deliverMarketplaceGreeting(job());
    expect(state.send).not.toHaveBeenCalled();
    expect(state.text).not.toHaveBeenCalled();
    expect(state.patches.at(-1)).toMatchObject({ status: "skipped", lastError: expect.stringContaining("suspendida") });
  });
  it.each([
    opening,
    "Buenas noches. ¿Sigue disponible? https://m.facebook.com/marketplace/item/123?ref=share",
    "https://facebook.com/marketplace/item/123/",
    "Hola! https://www.facebook.com/marketplace/item/123/",
  ])("reconoce la consulta genérica: %s", text => expect(isMarketplaceOpening(text)).toBe(true));
  it.each([
    "Hola", "¿Tienes Netflix? https://facebook.com/marketplace/item/123/",
    "Ya pagué https://facebook.com/marketplace/item/123/",
    "Hola https://facebook.com.evil.example/marketplace/item/123/",
    "Hola https://example.com/facebook.com/marketplace/item/123/",
    "Hola https://facebook.com/other/123/", "Quiero cambiar la contraseña https://facebook.com/marketplace/item/123/",
  ])("deja para la atención comercial los mensajes no genéricos: %s", text => expect(isMarketplaceOpening(text)).toBe(false));
  it("exige primera entrada, fecha vigente y chat habilitado", () => {
    expect(canSendMarketplaceGreeting(context(), "msg_initial", now)).toBe(true);
    for (const patch of [ { isGroup: true }, { isTest: true }, { aiPaused: true }, { aiEnabled: false },
      { handoffAt: now }, { hasOutbound: true }, { lineId: null }, { channel: "instagram" } ]) {
      expect(canSendMarketplaceGreeting(context(patch), "msg_initial", now)).toBe(false);
    }
    expect(canSendMarketplaceGreeting(context(), "msg_later", now)).toBe(false);
    expect(canSendMarketplaceGreeting(context(), "msg_initial", new Date(now.getTime()+16*60_000))).toBe(false);
    expect(canSendMarketplaceGreeting(context({firstMessage:{...context().firstMessage!,timestamp:new Date(NaN)}}),"msg_initial",now)).toBe(false);
  });
});

describe("entrega del saludo guardado", () => {
  it("No disponible cancela un saludo pendiente antes de consultar el texto", async () => {
    availability.mockResolvedValue({ enabled: true });
    await deliverMarketplaceGreeting(job());
    expect(state.send).not.toHaveBeenCalled(); expect(state.text).not.toHaveBeenCalled();
    expect(state.patches.at(-1)).toMatchObject({ status: "skipped" });
  });
  it("usa exactamente el texto configurado y conserva la cuenta de origen", async () => {
    await deliverMarketplaceGreeting(job());
    expect(state.send).toHaveBeenCalledExactlyOnceWith({ organizationId: "org_one", conversationId: "cv_one",
      text: "¡Buenas noches! ¿En que plataforma tienes interés?", aiGenerated: true, origin: "template", expectedWhatsappWebAccountId: "waweb_original" });
    expect(state.patches.at(-1)).toMatchObject({status:"sent",outgoingMessageId:"msg_saludo",leaseUntil:null});
  });
  it("una respuesta humana mientras se resuelve el texto cancela el saludo", async () => {
    state.context.mockResolvedValueOnce(context()).mockResolvedValueOnce(context({hasOutbound:true}));
    await deliverMarketplaceGreeting(job());
    expect(state.send).not.toHaveBeenCalled();
    expect(state.patches.at(-1)).toMatchObject({status:"skipped"});
  });
  it("omite la pregunta si el cliente ya indicó una plataforma antes de enviar", async () => {
    state.context.mockResolvedValueOnce(context()).mockResolvedValueOnce(context({ latestInboundText: "Netflix por favor" }));
    await deliverMarketplaceGreeting(job());
    expect(state.send).not.toHaveBeenCalled();
    expect(state.patches.at(-1)).toMatchObject({ status: "skipped" });
  });
  it("un cambio de línea requiere revisión y nunca envía por otra", async () => {
    state.context.mockResolvedValue(context({lineId:"waweb_other"}));
    await deliverMarketplaceGreeting(job());
    expect(state.send).not.toHaveBeenCalled();
    expect(state.patches.at(-1)).toMatchObject({status:"needs_review"});
  });
  it("una desconexión previa se reintenta, pero una entrega incierta no", async () => {
    state.send.mockRejectedValueOnce(new SendError("not_connected","offline"));
    await deliverMarketplaceGreeting(job());
    expect(state.patches.at(-1)).toMatchObject({status:"pending",nextAttemptAt:new Date(now.getTime()+15_000)});
    state.send.mockRejectedValueOnce(new SendError("whatsapp_web_error","uncertain"));
    await deliverMarketplaceGreeting(job());
    expect(state.patches.at(-1)).toMatchObject({status:"needs_review"});
  });
  it("un transporte colgado no bloquea indefinidamente la cola ni se vuelve a intentar", async () => {
    state.send.mockImplementation(()=>new Promise(()=>{}));
    const delivery=deliverMarketplaceGreeting(job());
    await vi.advanceTimersByTimeAsync(45_001);
    await delivery;
    expect(state.send).toHaveBeenCalledOnce();
    expect(state.patches.at(-1)).toMatchObject({status:"needs_review"});
  });
  it("no envía con la función desactivada o sin texto guardado", async () => {
    state.enabled=false;
    await deliverMarketplaceGreeting(job());
    expect(state.send).not.toHaveBeenCalled();
    state.enabled=true;state.text.mockResolvedValue(null);
    await deliverMarketplaceGreeting(job());
    expect(state.send).not.toHaveBeenCalled();
    expect(state.patches.at(-1)).toMatchObject({status:"needs_review"});
  });
});
