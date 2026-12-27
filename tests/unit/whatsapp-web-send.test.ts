import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getWhatsappWebMessageReactions,
  editWhatsappWebMessage,
  performWhatsappWebChatAction,
  reactToWhatsappWebMessage,
  sendWhatsappWebMedia,
  sendWhatsappWebReply,
  sendWhatsappWebText,
} from "@/server/whatsapp-web/client";

vi.mock("@/server/inbox/ingest", () => ({
  ensureWhatsappWebGroupConversation: vi.fn(),
  ingestInboundMessage: vi.fn(),
  ingestManualOutboundMessage: vi.fn(),
  ingestWhatsappWebMessageEdit: vi.fn(),
  syncWhatsappWebUnreadCount: vi.fn(),
}));
vi.mock("@/server/whatsapp-rust/client", () => ({
  lineasWhatsappRust: vi.fn(() => ({})),
  markWhatsappRustChatRead: vi.fn(),
  whatsappRustAccountConfigured: vi.fn(() => false),
}));

const sendMessage = vi.fn();
const evaluate = vi.fn();
const getChats = vi.fn();
const sendSeen = vi.fn();
const getChatById = vi.fn();
const getMessageById = vi.fn();
const react = vi.fn();
const getReactions = vi.fn();
const reply = vi.fn();
const edit = vi.fn();
const getQuotedChat = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  evaluate.mockResolvedValue(undefined);
  getChats.mockResolvedValue([{ id: { _serialized: "27947973005491@lid" } }]);
  sendSeen.mockResolvedValue(true);
  react.mockResolvedValue(undefined);
  getReactions.mockResolvedValue([
    { aggregateEmoji: "👍", senders: [{}, {}], hasReactionByMe: true },
  ]);
  reply.mockResolvedValue({ id: { fromMe: true, remote: "27947973005491@lid", id: "REPLY1" } });
  edit.mockResolvedValue({ body: "Corregido" });
  getQuotedChat.mockResolvedValue({ id: { _serialized: "27947973005491@lid" } });
  getMessageById.mockResolvedValue({
    react,
    getReactions,
    reply,
    edit,
    getChat: getQuotedChat,
    fromMe: true,
    type: "chat",
  });
  getChatById.mockResolvedValue({ sendSeen, getContact: vi.fn().mockResolvedValue(null) });
  vi.stubGlobal("__strbxWhatsappWeb", new Map([["strbx-crm", {
    accountId: "strbx-crm",
    organizationId: "org_test",
    state: "ready",
    client: { sendMessage, getChats, getChatById, getMessageById, pupPage: { evaluate } },
    crmOutboundIds: new Set(),
    crmEditIds: new Set(),
    pendingSends: new Set(),
    webChatIdsByPhone: new Map([["573152485340", "27947973005491@lid"]]),
  }]]));
});
afterEach(() => vi.unstubAllGlobals());

describe("envío QR sin duplicados ni falsos errores", () => {
  it("envía directamente al LID explícito sin convertirlo ni buscar otro teléfono", async () => {
    sendMessage.mockResolvedValue({ id: { fromMe: true, remote: "27947973005491@lid", id: "LID1" } });
    await expect(sendWhatsappWebText("strbx-crm", "27947973005491@lid", "Pago"))
      .resolves.toBe("web:strbx-crm:true_27947973005491@lid_LID1");
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith("27947973005491@lid", "Pago", { waitUntilMsgSent: true });
    expect(getChats).not.toHaveBeenCalled();
  });
  it("devuelve una llave completa y compartida con el echo", async () => {
    sendMessage.mockResolvedValue({
      id: { fromMe: true, remote: "27947973005491@lid", id: "OUT1" },
    });
    expect(await sendWhatsappWebText("strbx-crm", "573152485340", "Hola"))
      .toBe("web:strbx-crm:true_27947973005491@lid_OUT1");
    expect(sendMessage).toHaveBeenCalledWith("27947973005491@lid", "Hola", {
      waitUntilMsgSent: true,
    });
    expect(evaluate).toHaveBeenCalledOnce();
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("no envía si la sesión se detiene mientras prepara el mensaje", async () => {
    evaluate.mockImplementationOnce(async () => {
      const sessions = (globalThis as unknown as { __strbxWhatsappWeb: Map<string, { client: unknown; state: string }> }).__strbxWhatsappWeb;
      const session = sessions.get("strbx-crm")!;
      session.client = null;
      session.state = "auth_failure";
    });
    await expect(sendWhatsappWebText("strbx-crm", "573152485340", "Hola")).rejects.toThrow("dejó de estar disponible");
    expect(sendMessage).not.toHaveBeenCalled();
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

  it("envía un sticker WebP con la opción nativa de WhatsApp Web", async () => {
    sendMessage.mockResolvedValue({
      id: { fromMe: true, remote: "27947973005491@lid", id: "STICKER1" },
    });
    await sendWhatsappWebMedia({
      accountId: "strbx-crm",
      recipient: "573152485340",
      data: Buffer.from("sticker"),
      mimeType: "image/webp",
      fileName: "sticker.webp",
      sendAsSticker: true,
    });
    expect(sendMessage.mock.calls[0]?.[2]).toEqual({
      sendMediaAsSticker: true,
      waitUntilMsgSent: true,
    });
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

  it("consulta las reacciones sin exponer los remitentes", async () => {
    evaluate.mockResolvedValueOnce(undefined).mockResolvedValueOnce([{
      id: "true_chat_MESSAGE1",
      reactions: [{ aggregateEmoji: "👍", senders: [{}, {}], hasReactionByMe: true }],
    }]);
    await expect(getWhatsappWebMessageReactions({
      organizationId: "org_test",
      accountId: "strbx-crm",
      waMessageId: "web:strbx-crm:true_chat_MESSAGE1",
    })).resolves.toEqual([
      { emoji: "👍", count: 2, hasReactionByMe: true },
    ]);

    expect(getReactions).not.toHaveBeenCalled();
    expect(evaluate).toHaveBeenCalledTimes(2);
  });

  it("envía una reacción al mensaje de la sesión correcta", async () => {
    await expect(reactToWhatsappWebMessage({
      organizationId: "org_test",
      accountId: "strbx-crm",
      waMessageId: "web:strbx-crm:true_chat_MESSAGE1",
      emoji: "❤️",
    })).resolves.toBeUndefined();

    expect(react).toHaveBeenCalledWith("❤️");
    expect(getReactions).not.toHaveBeenCalled();
  });

  it("responde citando el original y conserva la línea del chat", async () => {
    await expect(sendWhatsappWebReply({
      organizationId: "org_test",
      accountId: "strbx-crm",
      recipient: "573152485340",
      waMessageId: "web:strbx-crm:true_27947973005491@lid_ORIGINAL",
      text: "Te respondo sobre eso",
    })).resolves.toBe("web:strbx-crm:true_27947973005491@lid_REPLY1");

    expect(reply).toHaveBeenCalledWith("Te respondo sobre eso", "27947973005491@lid", {
      waitUntilMsgSent: true,
    });
    expect(evaluate).toHaveBeenCalledOnce();
  });

  it("no permite citar un mensaje encontrado con la sesión de otra organización", async () => {
    await expect(sendWhatsappWebReply({
      organizationId: "org_otra",
      accountId: "strbx-crm",
      recipient: "573152485340",
      waMessageId: "web:strbx-crm:true_27947973005491@lid_ORIGINAL",
      text: "Respuesta",
    })).rejects.toThrow("no pertenece a esta organización");
    expect(reply).not.toHaveBeenCalled();
  });

  it("edita un mensaje propio de texto desde la sesión propietaria", async () => {
    await expect(editWhatsappWebMessage({
      organizationId: "org_test",
      accountId: "strbx-crm",
      waMessageId: "web:strbx-crm:true_27947973005491@lid_ORIGINAL",
      text: "Corregido",
    })).resolves.toBeUndefined();
    expect(edit).toHaveBeenCalledWith("Corregido");
  });

  it("rechaza la edición de un mensaje que no envió el negocio", async () => {
    getMessageById.mockResolvedValueOnce({ fromMe: false, type: "chat", edit, getChat: getQuotedChat });
    await expect(editWhatsappWebMessage({
      organizationId: "org_test",
      accountId: "strbx-crm",
      waMessageId: "web:strbx-crm:false_27947973005491@lid_INBOUND",
      text: "No permitido",
    })).rejects.toThrow("Solo se pueden editar mensajes de texto enviados");
    expect(edit).not.toHaveBeenCalled();
  });

  it("recupera el mensaje desde el chat si aún no está en la colección local", async () => {
    const recoveredMessage = {
      id: { fromMe: true, remote: "573152485340@c.us", id: "MESSAGE1" },
      react,
      getReactions,
    };
    getMessageById.mockRejectedValueOnce(new Error("Mensaje no encontrado"));
    getChatById.mockResolvedValueOnce({
      fetchMessages: vi.fn().mockResolvedValue([recoveredMessage]),
    });

    await expect(reactToWhatsappWebMessage({
      organizationId: "org_test",
      accountId: "strbx-crm",
      waMessageId: "web:strbx-crm:true_573152485340@c.us_MESSAGE1",
      emoji: "❤️",
    })).resolves.toBeUndefined();

    expect(getChatById).toHaveBeenCalledWith("573152485340@c.us");
    expect(react).toHaveBeenCalledWith("❤️");
  });

  it("trata una lista de reacciones ausente como vacía", async () => {
    evaluate.mockResolvedValueOnce(undefined).mockResolvedValueOnce([{
      id: "true_chat_MESSAGE1",
      reactions: undefined,
    }]);
    await expect(getWhatsappWebMessageReactions({
      organizationId: "org_test",
      accountId: "strbx-crm",
      waMessageId: "web:strbx-crm:true_chat_MESSAGE1",
    })).resolves.toEqual([]);
  });

  it("no permite consultar mensajes con la sesión de otra organización", async () => {
    await expect(getWhatsappWebMessageReactions({
      organizationId: "org_otra",
      accountId: "strbx-crm",
      waMessageId: "web:strbx-crm:true_chat_MESSAGE1",
    })).rejects.toThrow("no pertenece a esta organización");
    expect(getMessageById).not.toHaveBeenCalled();
  });
});
