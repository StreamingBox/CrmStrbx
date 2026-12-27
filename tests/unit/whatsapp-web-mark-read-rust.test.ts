import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  configured: vi.fn((accountId: string, phone: string | null) =>
    accountId === "waweb_linea2" && phone === "573152485340"),
  lines: vi.fn(() => ({
    waweb_linea2: { url: "http://whatsapp-rust-linea2:8080", phone: "573152485340" },
  })),
  getUnreadIds: vi.fn(),
  decode: vi.fn(),
  markRead: vi.fn(),
}));

vi.mock("@/server/whatsapp-rust/client", () => ({
  lineasWhatsappRust: state.lines,
  markWhatsappRustChatRead: state.markRead,
  whatsappRustAccountConfigured: state.configured,
}));
vi.mock("@/server/whatsapp-rust/identidad", () => ({
  claveMensajeWhatsappRust: state.decode,
}));
vi.mock("@/server/inbox/read-receipts", () => ({
  getLatestInboundWhatsappMessageIds: state.getUnreadIds,
}));
vi.mock("@/server/inbox/ingest", () => ({
  ensureWhatsappWebGroupConversation: vi.fn(),
  ingestInboundMessage: vi.fn(),
  ingestManualOutboundMessage: vi.fn(),
  ingestWhatsappWebMessageEdit: vi.fn(),
  syncWhatsappWebUnreadCount: vi.fn(),
}));

const { performWhatsappWebChatAction } = await import("@/server/whatsapp-web/client");

beforeEach(() => {
  vi.clearAllMocks();
  state.getUnreadIds.mockResolvedValue(["web:waweb_linea2:false_27947973005491@lid_MSG1"]);
  state.decode.mockReturnValue({
    accountId: "waweb_linea2",
    jid: "27947973005491@lid",
    id: "MSG1",
    fromMe: false,
    participant: null,
  });
  state.markRead.mockResolvedValue(undefined);
});

describe("lectura en WhatsApp-Rust desde la Bandeja", () => {
  it("envía a la línea correcta los IDs entrantes pendientes y sincroniza el chat", async () => {
    await expect(performWhatsappWebChatAction({
      organizationId: "org_1",
      accountId: "waweb_linea2",
      conversationId: "conv_1",
      unreadCount: 1,
      identity: "573001234567",
      phone: "573001234567",
      name: "Cliente",
      isGroup: false,
      action: "markRead",
    })).resolves.toEqual({ available: true });

    expect(state.getUnreadIds).toHaveBeenCalledWith("org_1", "conv_1", 1);
    expect(state.configured).toHaveBeenCalledWith("waweb_linea2", "573152485340");
    expect(state.markRead).toHaveBeenCalledWith({
      accountId: "waweb_linea2",
      remoteJid: "27947973005491@lid",
      messages: [{ remoteJid: "27947973005491@lid", id: "MSG1", participant: null }],
    });
  });

  it("usa el último mensaje para encontrar el JID exacto cuando el CRM ya mostraba el chat leído", async () => {
    await performWhatsappWebChatAction({
      organizationId: "org_1",
      accountId: "waweb_linea2",
      conversationId: "conv_1",
      unreadCount: 0,
      identity: "573001234567",
      phone: "573001234567",
      name: "Cliente",
      isGroup: false,
      action: "markRead",
    });

    expect(state.getUnreadIds).toHaveBeenCalledWith("org_1", "conv_1", 1);
    expect(state.configured).toHaveBeenCalledWith("waweb_linea2", "573152485340");
    expect(state.markRead).toHaveBeenCalledWith(expect.objectContaining({
      remoteJid: "27947973005491@lid",
      messages: [{ remoteJid: "27947973005491@lid", id: "MSG1", participant: null }],
    }));
  });

  it("no pasa a otra línea mensajes de otro conector ni salientes", async () => {
    state.getUnreadIds.mockResolvedValue([
      "web:waweb_otra:false_573001234567@c.us_MSG2",
      "web:waweb_linea2:true_573001234567@c.us_MSG3",
    ]);
    state.decode
      .mockReturnValueOnce({ accountId: "waweb_otra", jid: "573001234567@c.us", id: "MSG2", fromMe: false, participant: null })
      .mockReturnValueOnce({ accountId: "waweb_linea2", jid: "573001234567@c.us", id: "MSG3", fromMe: true, participant: null });

    await performWhatsappWebChatAction({
      organizationId: "org_1",
      accountId: "waweb_linea2",
      conversationId: "conv_1",
      unreadCount: 2,
      identity: "573001234567",
      phone: "573001234567",
      name: "Cliente",
      isGroup: false,
      action: "markRead",
    });

    expect(state.markRead).toHaveBeenCalledWith({
      accountId: "waweb_linea2",
      remoteJid: "573001234567",
      messages: [],
    });
  });
});
