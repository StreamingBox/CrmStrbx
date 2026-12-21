import { afterEach, describe, expect, it, vi } from "vitest";
import { startWhatsappWebSync, whatsappWebSyncStatus, startWhatsappWebConversationSync,
  whatsappWebConversationSyncStatus, sincronizarHistorialMigracion, estadoHistorialMigracion } from "@/server/whatsapp-web/client";
import { ingestInboundMessage, restoreEmptyWhatsappWebMessageText, syncWhatsappWebUnreadCount } from "@/server/inbox/ingest";
import { ensureAssetAvailable } from "@/server/whatsapp/media";
import { knownWhatsappWebMessages, prioritizeWhatsappChats } from "@/server/whatsapp-web/history";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.mock("@/server/inbox/ingest", () => ({
  ensureWhatsappWebGroupConversation: vi.fn().mockResolvedValue(null), ingestInboundMessage: vi.fn(),
  ingestManualOutboundMessage: vi.fn(), ingestWhatsappWebMessageEdit: vi.fn(), syncWhatsappWebUnreadCount: vi.fn(),
  restoreEmptyWhatsappWebMessageText: vi.fn().mockResolvedValue(true),
}));
vi.mock("@/server/whatsapp/media", () => ({ ensureAssetAvailable: vi.fn().mockResolvedValue(null) }));
vi.mock("@/server/whatsapp-web/history", async (original) => ({
  ...await original<typeof import("@/server/whatsapp-web/history")>(), knownWhatsappWebMessages: vi.fn(),
}));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("sincronización incremental de WhatsApp", () => {
  it("importa solo lo nuevo y recupera media fallida sin resolver cada duplicado", async () => {
    vi.stubEnv("WHATSAPP_TRANSPORT", "web");
    const chat = { id: { _serialized: "test@g.us" }, isGroup: true, name: "Grupo ficticio", unreadCount: 0,
      fetchMessages: vi.fn() };
    const makeMessage = (id: string) => ({ id: { _serialized: id }, from: "test@g.us", fromMe: false,
      isStatus: false, type: "chat", body: "Prueba", timestamp: 1, hasQuotedMsg: false, getChat: vi.fn().mockResolvedValue(chat) });
    const old = makeMessage("old"); const fresh = makeMessage("fresh");
    const notice = { ...makeMessage("notice"), type: "notification_template", body: "" };
    chat.fetchMessages.mockResolvedValue([old, fresh, notice]);
    vi.mocked(knownWhatsappWebMessages).mockResolvedValue([
      { waMessageId: "web:account:old", mediaAssetId: "asset_old", fetchStatus: "failed", needsContentRecovery: false },
    ]);
    const client = { getChats: vi.fn().mockResolvedValue([chat]) };
    vi.stubGlobal("__strbxWhatsappWeb", new Map([["account", { accountId: "account", organizationId: "org_test",
      state: "ready", client, webChatIdsByPhone: new Map() }]]));
    vi.stubGlobal("__strbxWhatsappWebSyncJobs", new Map());
    startWhatsappWebSync("org_test");
    await vi.waitFor(() => expect(whatsappWebSyncStatus("org_test").state).toBe("completed"));
    expect(old.getChat).not.toHaveBeenCalled();
    expect(notice.getChat).not.toHaveBeenCalled();
    expect(ingestInboundMessage).toHaveBeenCalledOnce();
    expect(ingestInboundMessage).toHaveBeenCalledWith(expect.objectContaining({ waMessageId: "web:account:fresh", historicalSync: true }));
    expect(ensureAssetAvailable).toHaveBeenCalledWith("org_test", "asset_old", true);
  });
  it("atiende primero no leídos y después los chats recientes", () => {
    const rows = [{ unreadCount: 0, timestamp: 50 }, { unreadCount: 2, timestamp: 1 }, { unreadCount: 0, timestamp: 100 }];
    expect(prioritizeWhatsappChats(rows)).toEqual([rows[1], rows[2], rows[0]]);
    expect(rows[0]?.timestamp).toBe(50);
  });
  it("marca el historial completo aunque falle el contador auxiliar de no leídos", async () => {
    vi.stubEnv("WHATSAPP_TRANSPORT", "web");
    const temp = await mkdtemp(join(tmpdir(), "strbx-whatsapp-migration-"));
    vi.stubEnv("WHATSAPP_WEB_DATA_PATH", join(temp, "profiles", "session"));
    const chat = { id: { _serialized: "fixture@g.us" }, isGroup: true, name: "Prueba", unreadCount: 0 };
    const client = {
      getChats: vi.fn().mockResolvedValue([chat]),
      pupPage: { evaluate: vi.fn().mockResolvedValue({ total: 0, mensajes: [] }) },
    };
    vi.mocked(syncWhatsappWebUnreadCount).mockRejectedValueOnce(new Error("fallo de prueba"));
    vi.stubGlobal("__strbxWhatsappWeb", new Map([["account", { accountId: "account", organizationId: "org_test",
      state: "ready", client, webChatIdsByPhone: new Map() }]]));
    vi.stubGlobal("__strbxWhatsappWebMigrationJobs", new Map());
    try {
      expect(sincronizarHistorialMigracion("org_test", "account")).toMatchObject({ state: "running" });
      await vi.waitFor(() => expect(estadoHistorialMigracion("org_test", "account")?.state).toBe("completed"));
      const [file] = await readdir(join(temp, "profiles", "whatsapp-migration"));
      const checkpoints = await readFile(join(temp, "profiles", "whatsapp-migration", file!), "utf8");
      expect(checkpoints).toContain('"fixture@g.us"');
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  });
  it("registra la fase y un detalle saneado al fallar la lectura histórica", async () => {
    vi.stubEnv("WHATSAPP_TRANSPORT", "web");
    const temp = await mkdtemp(join(tmpdir(), "strbx-whatsapp-history-error-"));
    vi.stubEnv("WHATSAPP_WEB_DATA_PATH", join(temp, "profiles", "session"));
    const chat = { id: { _serialized: "573001234567-123456789@g.us" }, isGroup: true, name: "Prueba", unreadCount: 0 };
    const client = {
      getChats: vi.fn().mockResolvedValue([chat]),
      pupPage: { evaluate: vi.fn().mockRejectedValue(new Error("Fallo 573001234567-123456789@g.us https://privado.invalid/recurso")) },
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("__strbxWhatsappWeb", new Map([["account", { accountId: "account", organizationId: "org_test",
      state: "ready", client, webChatIdsByPhone: new Map() }]]));
    vi.stubGlobal("__strbxWhatsappWebMigrationJobs", new Map());
    try {
      sincronizarHistorialMigracion("org_test", "account");
      await vi.waitFor(() => expect(estadoHistorialMigracion("org_test", "account")?.state).toBe("failed"), { timeout: 8000 });
      const entry = warn.mock.calls.find(([message]) => message === "[whatsapp-web] chat pendiente de recuperación");
      expect(entry?.[1]).toMatchObject({ etapa: "lectura_historial", tipo: "Error" });
      expect(String((entry?.[1] as { detalle?: string } | undefined)?.detalle)).toContain("[chat]");
      expect(String((entry?.[1] as { detalle?: string } | undefined)?.detalle)).not.toContain("privado.invalid");
      expect(String((entry?.[1] as { detalle?: string } | undefined)?.detalle)).not.toContain("573001234567");
    } finally {
      warn.mockRestore();
      await rm(temp, { recursive: true, force: true });
    }
  });
  it("termina el historial cuando WhatsApp repite la última página sin mensajes nuevos", async () => {
    vi.stubEnv("WHATSAPP_TRANSPORT", "web");
    const temp = await mkdtemp(join(tmpdir(), "strbx-whatsapp-history-end-"));
    vi.stubEnv("WHATSAPP_WEB_DATA_PATH", join(temp, "profiles", "session"));
    const chat = { id: { _serialized: "fixture@g.us" }, isGroup: true, name: "Prueba", unreadCount: 0 };
    const olderMessage = {
      id: { _serialized: "fixture@g.us_older" }, from: "fixture@g.us", fromMe: false,
      type: "chat", body: "Mensaje histórico", t: 1, hasQuotedMsg: false,
    };
    const client = {
      getChats: vi.fn().mockResolvedValue([chat]),
      pupPage: {
        evaluate: vi.fn((_fn: unknown, input: { anteriores: boolean }) => Promise.resolve(
          input.anteriores ? { total: 0, mensajes: [olderMessage] } : { total: 0, mensajes: [] }
        )),
      },
    };
    vi.stubGlobal("__strbxWhatsappWeb", new Map([["account", { accountId: "account", organizationId: "org_test",
      state: "ready", client, webChatIdsByPhone: new Map() }]]));
    vi.stubGlobal("__strbxWhatsappWebMigrationJobs", new Map());
    try {
      sincronizarHistorialMigracion("org_test", "account");
      await vi.waitFor(() => expect(estadoHistorialMigracion("org_test", "account")?.state).toBe("completed"));
      expect(estadoHistorialMigracion("org_test", "account")).toMatchObject({ chatsFound: 1, chatsProcessed: 1, errors: 0 });
      expect(client.pupPage.evaluate).toHaveBeenCalledTimes(3);
      expect(ingestInboundMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        waMessageId: "web:account:fixture@g.us_older", text: "Mensaje histórico", historicalSync: true,
      }));
      const [file] = await readdir(join(temp, "profiles", "whatsapp-migration"));
      const checkpoints = await readFile(join(temp, "profiles", "whatsapp-migration", file!), "utf8");
      expect(checkpoints).toContain('"fixture@g.us"');
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  });
  it("importa el caption interactivo y recupera un registro vacío sin reingestarlo", async () => {
    vi.stubEnv("WHATSAPP_TRANSPORT", "web");
    const chat = { id: { _serialized: "fixture@g.us" }, isGroup: true, name: "Prueba", unreadCount: 0,
      fetchMessages: vi.fn() };
    const makeMessage = (id: string) => ({ id: { _serialized: id }, from: "fixture@g.us", fromMe: false,
      type: "interactive", body: "", rawData: { caption: "Tu IA aprendió cosas nuevas" }, timestamp: 1,
      hasQuotedMsg: false, getChat: vi.fn().mockResolvedValue(chat) });
    const fresh = makeMessage("fresh"); const old = makeMessage("empty");
    chat.fetchMessages.mockResolvedValue([old, fresh]);
    vi.mocked(knownWhatsappWebMessages).mockResolvedValue([
      { waMessageId: "web:account:empty", mediaAssetId: null, fetchStatus: null, needsContentRecovery: true },
    ]);
    const client = { getChats: vi.fn().mockResolvedValue([chat]) };
    vi.stubGlobal("__strbxWhatsappWeb", new Map([["account", { accountId: "account", organizationId: "org_test",
      state: "ready", client, webChatIdsByPhone: new Map() }]]));
    vi.stubGlobal("__strbxWhatsappWebSyncJobs", new Map());
    startWhatsappWebSync("org_test");
    await vi.waitFor(() => expect(whatsappWebSyncStatus("org_test").state).toBe("completed"));
    expect(ingestInboundMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      waMessageId: "web:account:fresh", type: "text", text: "Tu IA aprendió cosas nuevas", historicalSync: true,
    }));
    expect(restoreEmptyWhatsappWebMessageText).toHaveBeenCalledExactlyOnceWith({
      organizationId: "org_test", waMessageId: "web:account:empty", text: "Tu IA aprendió cosas nuevas",
    });
    expect(old.getChat).not.toHaveBeenCalled();
  });
  it("el refresco individual usa solo su chat, no duplica trabajos ni permite otra organización", async () => {
    vi.stubEnv("WHATSAPP_TRANSPORT", "web");
    const chat = { id: { _serialized: "test@g.us" }, isGroup: true, unreadCount: 0,
      fetchMessages: vi.fn().mockResolvedValue([]) };
    const client = { getChats: vi.fn(), syncHistory: vi.fn().mockResolvedValue(false), getChatById: vi.fn().mockResolvedValue(chat) };
    vi.mocked(knownWhatsappWebMessages).mockResolvedValue([]);
    vi.stubGlobal("__strbxWhatsappWeb", new Map([["account", { accountId: "account", organizationId: "org_test",
      state: "ready", client, webChatIdsByPhone: new Map() }]]));
    vi.stubGlobal("__strbxWhatsappWebConversationSyncJobs", new Map());
    const input = { organizationId: "org_test", conversationId: "cv_fixture", accountId: "account",
      identity: "test@g.us", phone: null, isGroup: true };
    expect(startWhatsappWebConversationSync(input)).toHaveProperty("sync.state", "running");
    startWhatsappWebConversationSync(input);
    expect(startWhatsappWebConversationSync({ ...input, organizationId: "org_other" })).toEqual({ error: "not_ready" });
    await vi.waitFor(() => expect(whatsappWebConversationSyncStatus("org_test", "cv_fixture").state).toBe("completed"));
    expect(client.getChatById).toHaveBeenCalledTimes(3);
    expect(chat.fetchMessages).toHaveBeenCalledWith({ limit: 0 });
    expect(chat.fetchMessages).toHaveBeenCalledWith({ limit: 500 });
    expect(whatsappWebConversationSyncStatus("org_test", "cv_fixture").historyState).toBe("unknown");
    expect(client.getChats).not.toHaveBeenCalled();
  });
});
