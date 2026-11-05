import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestStreamingBoxCode, type StreamingBoxCodeAction } from "@/lib/streaming-box-codes/api";
import { apiRequest, sellInventoryAccount } from "@/lib/streaming-box-sales/api";

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
describe("renovación de sesión en Códigos", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
  afterEach(() => vi.unstubAllGlobals());
  it.each<StreamingBoxCodeAction>(["code", "approve", "temporary"])("renueva después de 401 y repite una sola vez la acción %s", async (action) => {
    fetchMock.mockResolvedValueOnce(json({ message: "No autorizado." }, 401))
      .mockResolvedValueOnce(json({ ok: true }))
      .mockResolvedValueOnce(json({ ok: true, code: "123456" }));
    await expect(requestStreamingBoxCode("netflix", "8255", action)).resolves.toMatchObject({ code: "123456" });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "https://strbx.com.co/api/codes/netflix/request", "https://strbx.com.co/api/auth/refresh", "https://strbx.com.co/api/codes/netflix/request",
    ]);
    const first = fetchMock.mock.calls[0]![1]; const retry = fetchMock.mock.calls[2]![1];
    expect(first?.body).toBe(JSON.stringify({ orderNumber: "8255", action }));
    expect(retry?.body).toBe(first?.body);
    expect(fetchMock.mock.calls.every(([, init]) => init?.credentials === "include")).toBe(true);
    expect(first).not.toHaveProperty("retryCodeAfterUnauthorized");
  });
  it("se detiene si el refresh no puede recuperar la sesión", async () => {
    fetchMock.mockResolvedValueOnce(json({ message: "No autorizado." }, 401)).mockResolvedValueOnce(json({}, 401));
    await expect(requestStreamingBoxCode("netflix", "8255")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("no entra en bucle si vuelve a fallar la consulta después del refresh", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 401)).mockResolvedValueOnce(json({ ok: true })).mockResolvedValueOnce(json({}, 401));
    await expect(requestStreamingBoxCode("netflix", "8255")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  it.each([403, 404, 409, 429, 500, 504])("no repite ni renueva ante HTTP %s", async (status) => {
    fetchMock.mockResolvedValueOnce(json({ message: "El proveedor rechazó la consulta" }, status));
    await expect(requestStreamingBoxCode("netflix", "8255")).rejects.toMatchObject({ status });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("no repite un resultado de red incierto", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("timeout"));
    await expect(requestStreamingBoxCode("disney", "8255")).rejects.toMatchObject({ status: null });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("mantiene los errores funcionales sin reintentar", async () => {
    fetchMock.mockResolvedValueOnce(json({ ok: false, status: "limit_reached" }));
    await expect(requestStreamingBoxCode("netflix", "8255")).resolves.toMatchObject({ ok: false, status: "limit_reached" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("YouTube conserva la renovación de la consulta GET", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 401)).mockResolvedValueOnce(json({ ok: true })).mockResolvedValueOnce(json({ code: "123456" }));
    await expect(requestStreamingBoxCode("youtube-premium-totp", "8255")).resolves.toMatchObject({ type: "totp", code: "123456" });
    expect(fetchMock.mock.calls[2]?.[0]).toBe("https://strbx.com.co/api/orders/8255/totp");
  });
  it("ventas y soporte no heredan la excepción aunque se pase la opción", async () => {
    fetchMock.mockResolvedValue(json({}, 401));
    await expect(sellInventoryAccount(15, 9, 1)).rejects.toMatchObject({ status: 401 });
    await expect(apiRequest("/support/tickets", { method: "POST", body: new FormData(), retryCodeAfterUnauthorized: true })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("comparte una sola renovación entre consultas simultáneas", async () => {
    let releaseRefresh: (value: Response) => void = () => {};
    let authorized = false;
    fetchMock.mockImplementation(async (url) => {
      if (String(url).endsWith("/auth/refresh")) {
        await new Promise<Response>((resolve) => { releaseRefresh = resolve; });
        authorized = true; return json({ ok: true });
      }
      return authorized ? json({ ok: true, code: "123456" }) : json({}, 401);
    });
    const pending = [requestStreamingBoxCode("netflix", "8255"), requestStreamingBoxCode("prime", "8256")];
    await vi.waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/auth/refresh"))).toHaveLength(1));
    releaseRefresh(json({ ok: true }));
    await Promise.all(pending);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/auth/refresh"))).toHaveLength(1);
  });
});
