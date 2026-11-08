import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ContactPanel } from "@/components/inbox/contact-panel";
import type { ConversationDto } from "@/lib/types";

const mocks = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn(), serialize: vi.fn(), publish: vi.fn(), paused: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(),
  withAuth: (handler: (...args: unknown[]) => unknown) => (...args: unknown[]) => handler({ userId: "u_fixture", organizationId: "org_fixture", role: "owner" }, ...args),
}));
vi.mock("@/server/inbox/queries", () => ({ getConversation: mocks.get, updateConversation: mocks.update, serializeConversation: mocks.serialize }));
vi.mock("@/server/events/bus", () => ({ publish: mocks.publish }));
vi.mock("@/server/whatsapp-web/suspension", () => ({ isWhatsappWebAutomationPaused: mocks.paused, whatsappAutomationPauseMessage: () => "La línea está en atención manual." }));
import { PATCH } from "@/app/api/conversations/[id]/route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockResolvedValue({ conversation: { id: "cv_fixture", whatsappWebAccountId: "line_fixture", aiEnabled: false, handoffAt: new Date() },
    contact: { isGroup: false, isReseller: false, excludeFromGoogleSync: false, aiPaused: false }, tags: [] });
  mocks.update.mockResolvedValue({ id: "cv_fixture", aiEnabled: true, handoffAt: null, handoffReason: null });
  mocks.serialize.mockReturnValue({ id: "cv_fixture", aiEnabled: true, handoffAt: null, handoffReason: null });
  mocks.paused.mockReturnValue(false);
});

const request = () => new Request("https://crm.test/api/conversations/cv_fixture", {
  method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ reactivate: true, aiEnabled: true }),
});
const params = { params: Promise.resolve({ id: "cv_fixture" }) };

describe("devolver control de una conversación a la IA", () => {
  it("reactiva solo el chat autenticado y publica su estado; no envía mensajes", async () => {
    const response = await PATCH(request(), params);
    expect(response.status).toBe(200);
    expect(mocks.get).toHaveBeenCalledWith("org_fixture", "cv_fixture");
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith("org_fixture", "cv_fixture", { reactivate: true, aiEnabled: true });
    expect(await response.json()).toMatchObject({ conversation: { aiEnabled: true, handoffAt: null, handoffReason: null } });
    expect(mocks.publish).toHaveBeenCalledExactlyOnceWith("org_fixture", expect.objectContaining({ type: "conversation.updated" }));
  });
  it("un chat ausente o ajeno no cambia estado", async () => {
    mocks.get.mockResolvedValue(null);
    expect((await PATCH(request(), params)).status).toBe(404);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it.each(["isGroup", "isReseller", "excludeFromGoogleSync", "aiPaused"])("conserva la exclusión %s", async (flag) => {
    mocks.get.mockResolvedValue({ conversation: { whatsappWebAccountId: "line_fixture" }, contact: { [flag]: true } });
    expect((await PATCH(request(), params)).status).toBe(409);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("no levanta la pausa operativa de una línea", async () => {
    mocks.paused.mockReturnValue(true);
    const response = await PATCH(request(), params);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "line_paused" } });
    expect(mocks.update).not.toHaveBeenCalled();
  });
  const conversation = (patch: Partial<ConversationDto> = {}): ConversationDto => ({
    id: "cv_fixture", channel: "whatsapp", contact: { id: "ct_fixture", name: "Prueba", phone: null, isGroup: false,
      clientNumber: null, isReseller: false, resellerNumber: null, countryFlag: null },
    whatsappAccount: null, stageName: null, tags: [], aiEnabled: false, handoffAt: "2026-11-07T20:00:00Z", handoffReason: "modelo",
    lastInboundAt: null, lastMessageAt: null, unreadCount: 0, windowOpen: true, windowRemainingMs: 0, windowPolicyApplies: false,
    humanWindow: null, composer: { media: true, structured: true }, preview: null, anuncio: null, ...patch,
  });
  const render = (chat: ConversationDto) => renderToStaticMarkup(createElement(ContactPanel, { conversation: chat,
    onPatchConversation: async () => {}, onTagsChanged: () => {}, onClose: () => {} }));
  it("muestra el botón aun durante atención humana, sin depender de la consulta del cerebro", () => {
    expect(render(conversation())).toContain("Devolver control a la IA");
    expect(render(conversation({ handoffAt: null }))).toContain("Devolver control a la IA");
    expect(render(conversation({ aiEnabled: true, handoffAt: null }))).not.toContain("Devolver control a la IA");
    expect(render({ ...conversation(), contact: { ...conversation().contact, isGroup: true } })).not.toContain("Devolver control a la IA");
  });
});
