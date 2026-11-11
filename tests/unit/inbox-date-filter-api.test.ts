import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ organizationId: "org_1", received: vi.fn(), search: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({
  UnauthorizedError: class UnauthorizedError extends Error {},
  requireSession: async () => ({ userId: "owner", role: "owner", organizationId: state.organizationId }),
}));
vi.mock("@/server/inbox/date-filter", () => ({ inboundConversationIdsOnDate: state.received }));
vi.mock("@/server/inbox/queries", () => ({ searchMessages: state.search }));
const receivedRoute = await import("@/app/api/conversations/received-on/route");
const searchRoute = await import("@/app/api/conversations/search/route");
beforeEach(() => {
  vi.clearAllMocks();
  state.organizationId = "org_1";
  state.received.mockResolvedValue(["conversation_1"]);
  state.search.mockResolvedValue({ results: [], hasMore: false });
});

describe("filtro de fecha autenticado", () => {
  it("consulta exclusivamente la organización de la sesión y no cachea resultados", async () => {
    const response = await receivedRoute.GET(new Request("http://localhost/api/conversations/received-on?date=2026-11-02&organizationId=otra"));
    expect(state.received).toHaveBeenCalledWith("org_1", "2026-11-02");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ date: "2026-11-02", timezone: "America/Bogota", conversationIds: ["conversation_1"] });
  });
  it.each(["", "2026-02-30", "ayer", "2026-11-02T00:00:00Z"])("no consulta la base con una fecha inválida: %s", async (date) => {
    const response = await receivedRoute.GET(new Request(`http://localhost/api/conversations/received-on?date=${encodeURIComponent(date)}`));
    expect(response.status).toBe(422);
    expect(state.received).not.toHaveBeenCalled();
  });
  it("la búsqueda de mensajes conserva la fecha elegida antes de limitar las coincidencias", async () => {
    await searchRoute.GET(new Request("http://localhost/api/conversations/search?q=netflix&receivedOn=2026-11-02"));
    expect(state.search).toHaveBeenCalledWith("org_1", "netflix", 40, "2026-11-02", false);
  });
  it("sin fecha la búsqueda sigue disponible para todo el historial", async () => {
    await searchRoute.GET(new Request("http://localhost/api/conversations/search?q=netflix"));
    expect(state.search).toHaveBeenCalledWith("org_1", "netflix", 40, undefined, false);
  });
  it("rechaza fechas inválidas también en la búsqueda", async () => {
    const response = await searchRoute.GET(new Request("http://localhost/api/conversations/search?q=netflix&receivedOn=2026-02-30"));
    expect(response.status).toBe(422);
    expect(state.search).not.toHaveBeenCalled();
  });
});
