import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  targets: [] as unknown[],
  markedIds: [] as string[],
  markWhatsapp: vi.fn(),
  findTargets: vi.fn(),
  markInDatabase: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  UnauthorizedError: class UnauthorizedError extends Error {},
  requireSession: async () => ({
    userId: "owner_1",
    organizationId: "org_1",
    role: "owner",
  }),
}));
vi.mock("@/server/inbox/queries", () => ({
  getConversationReadTargets: state.findTargets,
  markConversationsRead: state.markInDatabase,
}));
vi.mock("@/server/whatsapp-web/client", () => ({
  performWhatsappWebChatAction: state.markWhatsapp,
}));

const { POST } = await import("@/app/api/conversations/mark-read/route");

beforeEach(() => {
  vi.clearAllMocks();
  state.findTargets.mockResolvedValue(state.targets);
  state.markInDatabase.mockResolvedValue(state.markedIds);
  state.markWhatsapp.mockResolvedValue({ available: true });
});

const target = (id: string) => ({
  id,
  unreadCount: 2,
  channel: "whatsapp" as const,
  whatsappWebAccountId: "linea_1",
  identity: "573001234567",
  phone: "573001234567",
  name: "Cliente",
  isGroup: false,
});

function request(conversationIds: string[], syncWhatsappRead = false) {
  return new Request("http://localhost/api/conversations/mark-read", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ conversationIds, syncWhatsappRead }),
  });
}

describe("POST /api/conversations/mark-read", () => {
  it("marca en WhatsApp Web y CRM solo las conversaciones no leídas encontradas en la organización", async () => {
    state.targets = [target("conv_1")];
    state.markedIds = ["conv_1"];
    state.findTargets.mockResolvedValue(state.targets);
    state.markInDatabase.mockResolvedValue(state.markedIds);

    const response = await POST(request(["conv_1", "conv_1", "inexistente"]));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ marked: 1, whatsappFailures: 0 });
    expect(state.findTargets).toHaveBeenCalledWith("org_1", ["conv_1", "inexistente"], false);
    expect(state.markWhatsapp).toHaveBeenCalledWith({
      organizationId: "org_1",
      accountId: "linea_1",
      identity: "573001234567",
      phone: "573001234567",
      name: "Cliente",
      isGroup: false,
      conversationId: "conv_1",
      unreadCount: 2,
      action: "markRead",
    });
    expect(state.markInDatabase).toHaveBeenCalledWith("org_1", state.targets);
  });

  it("conserva el pendiente del CRM cuando WhatsApp no confirma la lectura", async () => {
    state.targets = [target("conv_1")];
    state.findTargets.mockResolvedValue(state.targets);
    state.markInDatabase.mockResolvedValue([]);
    state.markWhatsapp.mockRejectedValue(new Error("sesión desconectada"));

    const response = await POST(request(["conv_1"]));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ marked: 0, whatsappFailures: 1 });
    expect(state.markInDatabase).toHaveBeenCalledWith("org_1", []);
  });

  it("sincroniza WhatsApp al abrir un chat aunque el contador del CRM ya esté en cero", async () => {
    state.targets = [{ ...target("conv_1"), unreadCount: 0 }];
    state.findTargets.mockResolvedValue(state.targets);
    state.markInDatabase.mockResolvedValue([]);

    const response = await POST(request(["conv_1"], true));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ marked: 0, whatsappFailures: 0 });
    expect(state.findTargets).toHaveBeenCalledWith("org_1", ["conv_1"], true);
    expect(state.markWhatsapp).toHaveBeenCalledWith(expect.objectContaining({
      conversationId: "conv_1",
      unreadCount: 0,
      action: "markRead",
    }));
    expect(state.markInDatabase).toHaveBeenCalledWith("org_1", []);
  });

  it("rechaza una lista vacía", async () => {
    const response = await POST(request([]));
    expect(response.status).toBe(422);
    expect(state.findTargets).not.toHaveBeenCalled();
  });
});
