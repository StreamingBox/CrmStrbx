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
  getUnreadConversationReadTargets: state.findTargets,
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

function request(conversationIds: string[]) {
  return new Request("http://localhost/api/conversations/mark-read", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ conversationIds }),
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
    expect(state.findTargets).toHaveBeenCalledWith("org_1", ["conv_1", "inexistente"]);
    expect(state.markWhatsapp).toHaveBeenCalledWith({
      organizationId: "org_1",
      accountId: "linea_1",
      identity: "573001234567",
      phone: "573001234567",
      name: "Cliente",
      isGroup: false,
      action: "markRead",
    });
    expect(state.markInDatabase).toHaveBeenCalledWith("org_1", state.targets);
  });

  it("mantiene el marcado en CRM aunque WhatsApp Web no esté disponible y reporta el fallo", async () => {
    state.targets = [target("conv_1")];
    state.markedIds = ["conv_1"];
    state.findTargets.mockResolvedValue(state.targets);
    state.markInDatabase.mockResolvedValue(state.markedIds);
    state.markWhatsapp.mockRejectedValue(new Error("sesión desconectada"));

    const response = await POST(request(["conv_1"]));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ marked: 1, whatsappFailures: 1 });
    expect(state.markInDatabase).toHaveBeenCalledOnce();
  });

  it("rechaza una lista vacía", async () => {
    const response = await POST(request([]));
    expect(response.status).toBe(422);
    expect(state.findTargets).not.toHaveBeenCalled();
  });
});
