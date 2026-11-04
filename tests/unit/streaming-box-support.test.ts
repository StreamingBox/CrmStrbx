import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupportTicket, listSupportTickets, replacementMessage, supportSubscriptionId, validateSupportEvidence } from "@/lib/streaming-box-support/api";

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const file = () => new File([new Uint8Array([1, 2, 3])], "error.png", { type: "image/png" });
describe("soporte de cuentas de Streaming Box", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
  afterEach(() => vi.unstubAllGlobals());
  it("envía evidencia multipart con cookies y deja al navegador generar el boundary", async () => {
    fetchMock.mockResolvedValue(json({ ok: true, ticket: { id: 1 } }, 201));
    await createSupportTicket("#8147", "No permite ingresar a la cuenta", file());
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://strbx.com.co/api/support/tickets");
    expect(init?.credentials).toBe("include");
    expect(new Headers(init?.headers).has("content-type")).toBe(false);
    expect(init?.body).toBeInstanceOf(FormData);
    const form = init?.body as FormData;
    expect(form.get("subscriptionId")).toBe("8147");
    expect(form.get("evidence")).toBeInstanceOf(File);
  });
  it.each([401, 409, 500])("no repite creación ni reemplazo después de HTTP %s", async (status) => {
    fetchMock.mockResolvedValue(json({ message: "Error de soporte" }, status));
    await expect(createSupportTicket("8147", "No permite ingresar a la cuenta", file())).rejects.toThrow("Error de soporte");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("no repite una escritura con resultado de red desconocido", async () => {
    fetchMock.mockRejectedValue(new Error("network"));
    await expect(createSupportTicket("8147", "No permite ingresar a la cuenta", file())).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each(["0", "ORD-123", "-3", "8147x", "1e3", "2147483648"])("rechaza ID inválido %s", (id) => {
    expect(() => supportSubscriptionId(id)).toThrow(); expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rechaza archivos inválidos, vacíos o mayores de 6 MB", () => {
    for (const evidence of [{ type: "application/pdf", size: 100 }, { type: "image/png", size: 0 }, { type: "image/webp", size: 6 * 1024 * 1024 + 1 }]) expect(() => validateSupportEvidence(evidence)).toThrow();
    expect(() => validateSupportEvidence({ type: "image/jpeg", size: 6 * 1024 * 1024 })).not.toThrow();
  });
  it("solo una resolución replaced confirmada permite enviar credenciales", () => {
    const ticket = { status: "resolved", resolutionType: "replaced", resolutionMessage: "Tu cuenta ha sido reemplazada por: datos de prueba", newAccountId: 45 };
    expect(replacementMessage(ticket)).toBe(ticket.resolutionMessage);
    for (const patch of [{ status: "open" }, { status: "in_progress" }, { resolutionType: "repaired" }, { newAccountId: null }, { newAccountId: 0 }, { resolutionMessage: "  " }]) expect(replacementMessage({ ...ticket, ...patch })).toBeNull();
  });
  it("filtra el ID exacto en seguimiento para no entregar un caso de otra cuenta", async () => {
    fetchMock.mockResolvedValue(json({ tickets: [{ id: 1, subscriptionId: 8147, status: "open" }, { id: 2, subscriptionId: 18147, status: "resolved" }] }));
    const result = await listSupportTickets(1, 8147);
    expect(result.tickets.map((ticket) => ticket.id)).toEqual([1]); expect(result.total).toBe(1);
    expect(fetchMock.mock.calls[0]?.[0]).toContain("status=all&q=8147");
  });
  it("consulta cinco solicitudes por página", async () => {
    fetchMock.mockResolvedValue(json({ tickets: [], total: 0, openCount: 0 }));
    await listSupportTickets(3);
    expect(fetchMock.mock.calls[0]?.[0]).toContain("limit=5&offset=10");
  });
});
