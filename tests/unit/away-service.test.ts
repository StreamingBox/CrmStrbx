import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ settings: vi.fn(), context: vi.fn(), wake: vi.fn(), paused: vi.fn(), insert: vi.fn(), select: vi.fn() }));
vi.mock("@/server/away/settings", () => ({ getAwaySettings: mocks.settings }));
vi.mock("@/server/away/repository", () => ({ awayContext: mocks.context }));
vi.mock("@/server/away/worker", () => ({ wakeAwayWorker: mocks.wake }));
vi.mock("@/server/whatsapp-web/suspension", () => ({ isWhatsappWebAutomationPaused: mocks.paused }));
vi.mock("@/lib/db", async (original) => ({ ...await original<typeof import("@/lib/db")>(), getDb: () => ({
  insert: () => ({ ignore: () => ({ values: mocks.insert }) }),
  select: () => ({ from: () => ({ where: () => ({ limit: mocks.select }) }) }),
}) }));
import { handleAwayInbound } from "@/server/away/service";
describe("ingesta del aviso de ausencia", () => {
  const input = { organizationId: "org_test", conversationId: "cv_test", messageId: "msg_in" };
  const stored = new Map<string, unknown>();
  beforeEach(() => {
    vi.clearAllMocks(); stored.clear(); const now = new Date();
    mocks.settings.mockResolvedValue({ enabled: true, activationId: "away_test", activatedAt: new Date(now.getTime() - 1000), resumedAt: null });
    mocks.context.mockResolvedValue({ channel: "whatsapp", isGroup: false, isTest: false, isReseller: false, personal: false, aiPaused: false, lineId: "wa_original", inboundId: "msg_in", direction: "in", timestamp: now });
    mocks.paused.mockReturnValue(false);
    mocks.insert.mockImplementation(async (row) => { const key = `${row.organizationId}:${row.activationId}:${row.conversationId}`; if (!stored.has(key)) stored.set(key, row); });
  });
  it("mensajes concurrentes del mismo chat reservan un aviso por activación", async () => {
    await Promise.all([handleAwayInbound(input), handleAwayInbound({ ...input, messageId: "msg_2" })]);
    expect(stored.size).toBe(1);
    expect([...stored.values()][0]).toMatchObject({ organizationId: "org_test", sourceWhatsappWebAccountId: "wa_original" });
    mocks.settings.mockResolvedValue({ enabled: true, activationId: "away_new", activatedAt: new Date(Date.now() - 1000), resumedAt: null });
    await handleAwayInbound(input); expect(stored.size).toBe(2);
  });
  it("el historial no se responde ni consulta el estado de ausencia", async () => {
    expect(await handleAwayInbound({ ...input, historicalSync: true })).toBe(false);
    expect(mocks.settings).not.toHaveBeenCalled(); expect(stored.size).toBe(0);
  });
  it("desactivado permite continuar el flujo comercial", async () => {
    mocks.settings.mockResolvedValue({ enabled: false });
    expect(await handleAwayInbound(input)).toBe(false); expect(stored.size).toBe(0);
  });
  it("contactos excluidos permanecen en silencio y no van al agente", async () => {
    mocks.context.mockResolvedValue({ isGroup: true });
    expect(await handleAwayInbound(input)).toBe(true); expect(stored.size).toBe(0);
  });
  it("resuelve el evento vivo que ya había guardado la importación", async () => {
    mocks.select.mockResolvedValue([{ id: "msg_in" }]);
    expect(await handleAwayInbound({ organizationId: "org_test", conversationId: "cv_test", waMessageId: "wa_live" })).toBe(true);
    expect(mocks.context).toHaveBeenCalledWith("org_test", "cv_test", "msg_in"); expect(stored.size).toBe(1);
  });
});
