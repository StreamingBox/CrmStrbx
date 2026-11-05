import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ settings: vi.fn(), context: vi.fn(), human: vi.fn(), send: vi.fn(), paused: vi.fn(), finish: vi.fn() }));
vi.mock("@/server/away/settings", () => ({ getAwaySettings: mocks.settings }));
vi.mock("@/server/away/repository", () => ({ awayContext: mocks.context, humanRepliedAfter: mocks.human }));
vi.mock("@/server/whatsapp-web/suspension", () => ({ isWhatsappWebAutomationPaused: mocks.paused }));
vi.mock("@/server/inbox/send", () => ({ sendText: mocks.send, SendError: class extends Error { constructor(readonly code: string, text: string) { super(text); } } }));
vi.mock("@/lib/db", async (original) => ({ ...await original<typeof import("@/lib/db")>(), getDb: () => ({ update: () => ({ set: (patch: unknown) => ({ where: async () => mocks.finish(patch) }) }) }) }));
import { deliverAwayReply } from "@/server/away/worker";
import { SendError } from "@/server/inbox/send";
import { AWAY_MESSAGE } from "@/lib/away-mode";
import type { schema } from "@/lib/db";
const job = { id: "awrep_test", organizationId: "org_test", activationId: "away_test", conversationId: "cv_test", inboundMessageId: "msg_in", sourceWhatsappWebAccountId: "wa_original", status: "sending", attempts: 1, nextAttemptAt: new Date(), leaseUntil: null, outgoingMessageId: null, createdAt: new Date(), updatedAt: new Date() } as typeof schema.awayReply.$inferSelect;
describe("entrega de avisos de ausencia", () => {
  beforeEach(() => {
    vi.clearAllMocks(); const now = new Date();
    mocks.settings.mockResolvedValue({ enabled: true, activationId: "away_test", activatedAt: new Date(now.getTime() - 1000), resumedAt: null });
    mocks.context.mockResolvedValue({ channel: "whatsapp", isGroup: false, isTest: false, isReseller: false, personal: false, aiPaused: false, lineId: "wa_original", inboundId: "msg_in", direction: "in", timestamp: now });
    mocks.human.mockResolvedValue(false); mocks.paused.mockReturnValue(false); mocks.send.mockResolvedValue({ messageId: "msg_sent" });
  });
  it("envía exactamente el aviso por la línea original, sin LLM", async () => {
    await deliverAwayReply(job);
    expect(mocks.send).toHaveBeenCalledExactlyOnceWith({ organizationId: "org_test", conversationId: "cv_test", text: AWAY_MESSAGE, aiGenerated: true, origin: "template", awayActivationId: "away_test", expectedWhatsappWebAccountId: "wa_original" });
    expect(mocks.finish).toHaveBeenCalledWith(expect.objectContaining({ status: "sent", outgoingMessageId: "msg_sent" }));
  });
  it.each(["off", "activation", "line", "human", "suspended", "personal"])("cancela antes de enviar: %s", async (reason) => {
    const context = await mocks.context();
    if (reason === "off") mocks.settings.mockResolvedValue({ enabled: false });
    if (reason === "activation") mocks.settings.mockResolvedValue({ enabled: true, activationId: "away_other" });
    if (reason === "line") mocks.context.mockResolvedValue({ ...context, lineId: "wa_other" });
    if (reason === "human") mocks.human.mockResolvedValue(true);
    if (reason === "suspended") mocks.paused.mockReturnValue(true);
    if (reason === "personal") mocks.context.mockResolvedValue({ ...context, personal: true });
    await deliverAwayReply(job);
    expect(mocks.send).not.toHaveBeenCalled(); expect(mocks.finish).toHaveBeenCalledWith(expect.objectContaining({ status: "skipped" }));
  });
  it("un envío incierto pasa a revisión sin reintento", async () => {
    mocks.send.mockRejectedValue(new Error("transport timeout"));
    await deliverAwayReply(job);
    expect(mocks.send).toHaveBeenCalledTimes(1); expect(mocks.finish).toHaveBeenCalledWith(expect.objectContaining({ status: "needs_review" }));
  });
  it("reintenta desconexión previa al transporte con límite", async () => {
    mocks.send.mockRejectedValue(new SendError("not_connected", "No conectado"));
    await deliverAwayReply(job);
    expect(mocks.finish).toHaveBeenLastCalledWith(expect.objectContaining({ status: "pending", nextAttemptAt: expect.any(Date) }));
    await deliverAwayReply({ ...job, attempts: 5 });
    expect(mocks.finish).toHaveBeenLastCalledWith(expect.objectContaining({ status: "needs_review" }));
  });
});
