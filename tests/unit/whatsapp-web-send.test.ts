import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  performWhatsappWebChatAction,
  sendWhatsappWebMedia,
  sendWhatsappWebText,
} from "@/server/whatsapp-web/client";

vi.mock("@/server/inbox/ingest", () => ({
  ensureWhatsappWebGroupConversation: vi.fn(),
  ingestInboundMessage: vi.fn(),
  ingestManualOutboundMessage: vi.fn(),
  syncWhatsappWebUnreadCount: vi.fn(),
}));

const sendMessage = vi.fn();
const evaluate = vi.fn();
const getChats = vi.fn();
const sendSeen = vi.fn();
const getChatById = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  evaluate.mockResolvedValue(undefined);
  getChats.mockResolvedValue([{ id: { _serialized: "27947973005491@lid" } }]);
  sendSeen.mockResolvedValue(true);
  getChatById.mockResolvedValue({ sendSeen, getContact: vi.fn().mockResolvedValue(null) });
  vi.stubGlobal("__strbxWhatsappWeb", new Map([["strbx-crm", {
    accountId: "strbx-crm",
    organizationId: "org_test",
    state: "ready",
    client: { sendMessage, getChats, getChatById, pupPage: { evaluate } },
    crmOutboundIds: new Set(),
    pendingSends: new Set(),
    webChatIdsByPhone: new Map([["573152485340", "27947973005491@lid"]]),
  }]]));
});
afterEach(() => vi.unstubAllGlobals());

describe("envío QR sin duplicados ni falsos errores", () => {
  it("devuelve una llave completa y compartida con el echo", async () => {
    sendMessage.mockResolvedValue({
      id: { fromMe: true, remote: "27947973005491@lid", id: "OUT1" },
    });
    expect(await sendWhatsappWebText("strbx-crm", "573152485340", "Hola"))
      .toBe("web:strbx-crm:true_27947973005491@lid_OUT1");
    expect(evaluate).toHaveBeenCalledOnce();
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("un resultado vacío no dispara un segundo envío", async () => {
    sendMessage.mockResolvedValue(undefined);
    await expect(sendWhatsappWebText("strbx-crm", "573152485340", "Hola"))
      .rejects.toThrow("no confirmó el envío");
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("aplica la misma compatibilidad y confirmación al adjunto", async () => {
    sendMessage.mockResolvedValue({
      id: { fromMe: true, remote: "27947973005491@lid", id: "IMAGE1" },
    });
    expect(await sendWhatsappWebMedia({
      accountId: "strbx-crm",
      recipient: "573152485340", data: Buffer.from("imagen"),
      mimeType: "image/png", caption: "Hola",
    })).toBe("web:strbx-crm:true_27947973005491@lid_IMAGE1");
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(evaluate).toHaveBeenCalledOnce();
  });

  it("envía al JID exacto del grupo de esta sesión", async () => {
    const groupId = "120363012345678901@g.us";
    getChats.mockResolvedValue([
      { id: { _serialized: groupId }, isGroup: true },
    ]);
    sendMessage.mockResolvedValue({
      id: { fromMe: true, remote: groupId, id: "GROUP1" },
    });

    await sendWhatsappWebText("strbx-crm", groupId, "Hola grupo");

    expect(sendMessage).toHaveBeenCalledWith(groupId, "Hola grupo", {
      waitUntilMsgSent: true,
    });
  });

  it("no convierte ni envía el JID si el grupo no está en esa sesión", async () => {
    const groupId = "120363012345678901@g.us";
    getChats.mockResolvedValue([
      { id: { _serialized: "573001234567@c.us" }, isGroup: false },
    ]);

    await expect(sendWhatsappWebText("strbx-crm", groupId, "Hola grupo"))
      .rejects.toThrow("No se encontró este grupo en la sesión");
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("marca el chat como visto en WhatsApp Web", async () => {
    await performWhatsappWebChatAction({
      organizationId: "org_test",
      accountId: "strbx-crm",
      identity: "573152485340",
      phone: "573152485340",
      name: "Cliente",
      isGroup: false,
      action: "markRead",
    });

    expect(getChatById).toHaveBeenCalledWith("27947973005491@lid");
    expect(getChatById).toHaveBeenCalledOnce();
    expect(sendSeen).toHaveBeenCalledOnce();
  });
});
