import { afterEach, describe, expect, it, vi } from "vitest";
import { startWhatsappWebSync, whatsappWebSyncStatus, startWhatsappWebConversationSync,
  whatsappWebConversationSyncStatus } from "@/server/whatsapp-web/client";
import { ingestInboundMessage } from "@/server/inbox/ingest";
import { ensureAssetAvailable } from "@/server/whatsapp/media";
import { knownWhatsappWebMessages, prioritizeWhatsappChats } from "@/server/whatsapp-web/history";

vi.mock("@/server/inbox/ingest", () => ({
  ensureWhatsappWebGroupConversation: vi.fn().mockResolvedValue(null), ingestInboundMessage: vi.fn(),
  ingestManualOutboundMessage: vi.fn(), ingestWhatsappWebMessageEdit: vi.fn(), syncWhatsappWebUnreadCount: vi.fn(),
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
      { waMessageId: "web:account:old", mediaAssetId: "asset_old", fetchStatus: "failed" },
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
