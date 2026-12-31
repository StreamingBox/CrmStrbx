import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reads: [] as unknown[][],
  claim: "",
  writes: 1,
  insertions: [] as Record<string, unknown>[],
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
    insert: () => ({ values: (data: Record<string, unknown>) => {
      if ("reason" in data) mocks.insertions.push(data);
      return { onDuplicateKeyUpdate: async () => { mocks.claim = typeof data.requestId === "string" ? data.requestId : ""; } };
    } }),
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

import { authorizeNetflixTemporaryGuide, deliverNetflixCode, isNetflixCodeKeyword, isNetflixCodeRequestConfirmation, isNetflixTemporaryGuide } from "@/server/streaming-box-codes/delivery";
import { netflixCodeRequestStatusText } from "@/lib/automation-status";

const guide = `📺 Sigue estos pasos en tu TV para solucionarlo:

1️⃣ Dar clic en "Esta es mi cuenta" 👤
2️⃣ Estoy de viaje ✈️
3️⃣ Enviar email 📧
4️⃣ Informar al chat cuando solicites el código 💬 enviando la palabra "CÓDIGO".

Si necesitas ayuda, dime y con gusto te guío. 😊✅`;
const inbound = { id: "in", text: "CÓDIGO", direction: "in", createdAt: new Date("2026-11-19T16:55:00Z") };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers().setSystemTime(new Date("2026-11-19T17:00:00Z"));
  mocks.writes = 1;
  mocks.claim = "";
  mocks.insertions = [];
  mocks.reads = [
    [inbound], [{ text: guide, id: "guide", status: "sent", createdAt: new Date("2026-11-19T16:54:00Z") }],
    [{ phone: null }], [{ subscriptionId: 1, orderId: 2 }], [],
  ];
});
afterEach(() => vi.useRealTimers());

describe("autorización de Netflix en atención humana", () => {
  it("mantiene el reconocimiento de la palabra CÓDIGO con puntuación", () => {
    expect(isNetflixCodeKeyword(" Código! ")).toBe(true);
    expect(isNetflixCodeKeyword("CO.DIGO")).toBe(false);
  });

  it.each([
    "sí", "SI ✅", "ok", "Okay, por favor", "dale", "listo", "ya",
    "hecho", "perfecto", "de una", "correcto", "ya lo solicité",
    "ya solicité el código", "ya lo pedí", "ya envié el correo",
    "ya me llegó el código", "sí, ya lo solicité ✅",
  ])("reconoce una confirmación breve posterior a la guía: %s", (text) => {
    expect(isNetflixCodeRequestConfirmation(text)).toBe(true);
  });

  it.each([
    "gracias", "no", "no sé", "¿cuánto cuesta?", "necesito ayuda con Netflix",
    "me pide código", "quiero renovar", "listo para comprar",
  ])("no confunde una respuesta ajena con confirmación: %s", (text) => {
    expect(isNetflixCodeRequestConfirmation(text)).toBe(false);
  });

  it("solo reconoce la guía completa que usa el administrador", () => {
    expect(isNetflixTemporaryGuide(guide)).toBe(true);
    expect(isNetflixTemporaryGuide("Solicita el código temporal de Netflix desde tu TV y responde CÓDIGO.")).toBe(false);
  });

  it("autoriza la guía completa existente sin enviar un mensaje adicional", async () => {
    const outbound = { id: "guide", text: guide, direction: "out", status: "sent", createdAt: new Date("2026-11-19T16:54:00Z") };
    mocks.reads = [
      [{ text: guide, direction: "out", status: "sent" }], [{ phone: null }],
      [{ subscriptionId: 1, orderId: 2 }], [], [{ phone: null }], [outbound], [outbound],
    ];
    await expect(authorizeNetflixTemporaryGuide("org", "chat", "admin", "guide", guide)).resolves.toBe(true);
    expect(mocks.insertions).toContainEqual(expect.objectContaining({
      organizationId: "org", conversationId: "chat", actorId: "admin", reason: "netflix_guide", messageId: "guide",
    }));
    expect(mocks.send).not.toHaveBeenCalled();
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

  it("acepta una confirmación afirmativa bajo la misma guía vigente", async () => {
    mocks.reads[0] = [{ ...inbound, text: "Sí, ya lo solicité ✅" }];
    mocks.reads.splice(4, 1, ["claim"], [{ phone: null }], [{ subscriptionId: 1, orderId: 2 }]);
    const response = await deliverNetflixCode("org", "chat", "in");
    expect(response.status).toBe(200);
    expect(mocks.request).toHaveBeenCalledOnce();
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

describe("estado visible de la solicitud de código", () => {
  it("distingue consulta en curso, envío confirmado y fallo", () => {
    const createdAt = new Date("2026-11-19T17:00:00Z").toISOString();
    expect(netflixCodeRequestStatusText({ status: "requesting", createdAt })).toContain("Todavía no se ha enviado");
    expect(netflixCodeRequestStatusText({ status: "sent", createdAt })).toBe("Código de Netflix enviado al chat.");
    expect(netflixCodeRequestStatusText({ status: "failed", createdAt })).toContain("requiere revisión");
    expect(netflixCodeRequestStatusText({ status: "stalled", createdAt })).toContain("No cuentes con que el código llegó");
  });
});
