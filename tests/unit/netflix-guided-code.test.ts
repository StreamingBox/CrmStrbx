import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reads: [] as unknown[][],
  claim: "",
  writes: 1,
  request: vi.fn(async () => "1234"),
  send: vi.fn(async (input: { netflixGuideDelivery?: () => Promise<boolean> }) => {
    if (!await input.netflixGuideDelivery?.()) throw new Error("Faltó revalidar la autorización");
    return { messageId: "sent" };
  }),
  token: vi.fn(async () => "12:8"),
  audit: vi.fn(),
}));
vi.mock("@/lib/db", async (original) => {
  const db = await original<typeof import("@/lib/db")>();
  return { ...db, getDb: () => ({
    select: () => {
      const chain = { from: () => chain, where: () => chain, orderBy: () => chain,
        limit: async () => {
          const rows = mocks.reads.shift() ?? [];
          return rows[0] === "claim" ? [{ requestId: mocks.claim }] : rows;
        } };
      return chain;
    },
    update: () => ({ set: () => ({ where: async () => [{ affectedRows: mocks.writes }] }) }),
    insert: () => ({ values: (data: { requestId?: string }) => ({
      onDuplicateKeyUpdate: async () => { mocks.claim = data.requestId ?? ""; },
    }) }),
  }) };
});
vi.mock("@/server/dispatch/audit", () => ({
  auditAutomation: mocks.audit,
  automationToken: mocks.token,
  automationState: async (_org: string, _chat: string, options?: { netflixGuide: boolean }) => ({
    reason: options?.netflixGuide ? null : "handoff",
    conversation: { channel: "whatsapp", whatsappWebAccountId: "line", aiControlVersion: 12 },
  }),
}));
vi.mock("@/server/inbox/send", () => ({ sendText: mocks.send, SendError: Error }));
vi.mock("@/server/streaming-box-codes/automation", () => ({
  requestNetflixCode: mocks.request,
  getStreamingBoxCodeAutomation: async () => ({ enabled: true }),
  StreamingBoxCodeAutomationError: Error,
}));

import { deliverNetflixCode, isNetflixCodeKeyword } from "@/server/streaming-box-codes/delivery";

const guide = "Solicita el código temporal de Netflix desde tu TV. Cuando Netflix confirme que envió el correo, responde solo con la palabra CÓDIGO por este chat.";
const inbound = { id: "in", text: "CÓDIGO", direction: "in", createdAt: new Date("2026-11-19T16:55:00Z") };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers().setSystemTime(new Date("2026-11-19T17:00:00Z"));
  mocks.writes = 1;
  mocks.claim = "";
  mocks.reads = [
    [inbound], [{ text: guide, id: "guide", status: "sent", createdAt: new Date("2026-11-19T16:54:00Z") }],
    [{ phone: null }], [{ subscriptionId: 1, orderId: 2 }], [],
  ];
});
afterEach(() => vi.useRealTimers());

describe("autorización de Netflix en atención humana", () => {
  it("exige que el cliente escriba la palabra exacta", () => {
    expect(isNetflixCodeKeyword(" Código! ")).toBe(true);
    expect(isNetflixCodeKeyword("CO.DIGO")).toBe(false);
    expect(isNetflixCodeKeyword("Dale ya")).toBe(false);
  });

  it("la ruta ordinaria no puede consumir una guía del operador", async () => {
    expect((await deliverNetflixCode("org", "chat")).status).toBe(409);
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("requiere una guía vigente y que su reserva por pedido pertenezca al intento", async () => {
    mocks.writes = 0;
    expect((await deliverNetflixCode("org", "chat", "in")).status).toBe(409);
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("entrega por la línea autorizada y devuelve solo el estado", async () => {
    mocks.reads.splice(4, 1, ["claim"], [{ phone: null }], [{ subscriptionId: 1, orderId: 2 }]);
    const response = await deliverNetflixCode("org", "chat", "in");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, sent: true, platform: "Netflix" });
    expect(mocks.request).toHaveBeenCalledOnce();
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({
      conversationId: "chat", expectedWhatsappWebAccountId: "line", contextToken: "12:8",
    }));
  });

  it("descarta el intento si cambió el turno antes de consultar al proveedor", async () => {
    mocks.token.mockResolvedValueOnce("12:8").mockResolvedValueOnce("13:8");
    expect((await deliverNetflixCode("org", "chat", "in")).status).toBe(409);
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("no usa una guía expirada ni procesa un mensaje distinto al último", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"));
    expect((await deliverNetflixCode("org", "chat", "in")).status).toBe(409);
    mocks.reads = [[inbound], []];
    expect((await deliverNetflixCode("org", "chat", "older")).status).toBe(409);
    expect(mocks.request).not.toHaveBeenCalled();
  });
});
