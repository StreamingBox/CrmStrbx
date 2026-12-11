import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  apiRequest,
  currentUser,
  getAvailableInventory,
  getAvailableInventoryCount,
  inventoryUsesFallback,
  login,
  renewOrder,
  sellInventoryAccount,
  sellInventoryAccounts,
  StreamingBoxApiError,
} from "@/lib/streaming-box-sales/api";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("conector de ventas a Streaming Box", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("usa cookies del navegador para login y nunca guarda credenciales", async () => {
    fetchMock.mockResolvedValueOnce(json({ ok: true, user: { role: "admin" } }));
    await login("admin@example.com", "secret-value");

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://strbx.com.co/api/auth/login");
    expect(init?.credentials).toBe("include");
    expect(init?.cache).toBe("no-store");
    expect(init?.body).toBe(JSON.stringify({ email: "admin@example.com", password: "secret-value" }));
  });

  it("refresca una sola vez la sesión y repite una lectura protegida", async () => {
    fetchMock
      .mockResolvedValueOnce(json({ message: "No autorizado" }, 401))
      .mockResolvedValueOnce(json({ ok: true }))
      .mockResolvedValueOnce(json({ user: { role: "admin" } }));

    const result = await currentUser();
    expect(result.user.role).toBe("admin");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "https://strbx.com.co/api/auth/me",
      "https://strbx.com.co/api/auth/refresh",
      "https://strbx.com.co/api/auth/me",
    ]);
    expect(fetchMock.mock.calls.every(([, init]) => init?.credentials === "include")).toBe(true);
  });

  it("no reintenta una venta ante un 401; exige validación del operador", async () => {
    fetchMock.mockResolvedValueOnce(json({ message: "No autorizado" }, 401));

    await expect(sellInventoryAccount(19, 57, 8)).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://strbx.com.co/api/admin/inventory/19/sell");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("POST");
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ userId: 57, platformPriceId: 8 }));
  });

  it("renueva el pedido existente en la API, sin vender inventario ni repetir el cobro", async () => {
    fetchMock.mockResolvedValueOnce(json({
      ok: true,
      renewalOrderId: 91,
      renewalOrderCode: "RENO-91",
      deducted: 7000,
      currency: "COP",
      newBalance: 43000,
      newExpiry: "2027-01-09",
      deliveryMessage: "Listado completo de la cuenta renovada",
    }));

    await expect(renewOrder(42)).resolves.toMatchObject({
      renewalOrderId: 91,
      newExpiry: "2027-01-09",
      deliveryMessage: "Listado completo de la cuenta renovada",
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://strbx.com.co/api/admin/orders/42/renew");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify({ deductWallet: true }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("consulta el stock disponible por plataforma en la API de Streaming Box", async () => {
    fetchMock.mockResolvedValueOnce(json({ items: [], total: 3, page: 1, totalPages: 3 }));

    await expect(getAvailableInventoryCount(42)).resolves.toBe(3);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("https://strbx.com.co/api/admin/sales/inventory?platformId=42&page=1&limit=1");
    expect(init?.credentials).toBe("include");
  });

  it("lee cuentas de equivalencias sin conservar credenciales y marca la plataforma entregada", async () => {
    fetchMock.mockResolvedValueOnce(json({
      items: [{ id: 9, platform_id: 43, platform_name: "Netflix Internacional", status: "available", sale_priority: 1, used_fallback: true, password: "never-store-this" }],
      total: 1,
      page: 1,
      totalPages: 1,
    }));

    const result = await getAvailableInventory(42);
    expect(result).toMatchObject({
      total: 1,
      items: [{ id: 9, platform_id: 43, platform_name: "Netflix Internacional", used_fallback: true, maskedEmail: null }],
    });
    expect(result.items[0]).not.toHaveProperty("password");

    const [url] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("https://strbx.com.co/api/admin/sales/inventory?platformId=42&page=1&limit=20");
  });

  it("normaliza los indicadores de equivalencia y prioridad sin tratar 'false' como verdadero", async () => {
    fetchMock.mockResolvedValueOnce(json({
      items: [
        { id: 1, platform_id: 42, platform_name: "Netflix", status: "available", sale_priority: "0", used_fallback: "false" },
        { id: 2, platform_id: 43, platform_name: "Netflix Internacional", status: "available", sale_priority: "1", used_fallback: "1" },
      ],
      total: 2,
      page: 1,
      totalPages: 1,
    }));

    const result = await getAvailableInventory(42);
    expect(result.items.map(({ sale_priority, used_fallback }) => ({ sale_priority, used_fallback }))).toEqual([
      { sale_priority: false, used_fallback: false },
      { sale_priority: true, used_fallback: true },
    ]);
    expect(inventoryUsesFallback(result.items[0]!, 42)).toBe(false);
    expect(inventoryUsesFallback(result.items[1]!, 42)).toBe(true);
  });

  it("no reintenta una venta tras un error 5xx", async () => {
    fetchMock.mockResolvedValueOnce(json({ message: "Error interno." }, 500));
    await expect(sellInventoryAccount(19, 57, 8)).rejects.toBeInstanceOf(StreamingBoxApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("envía varias cuentas en una sola escritura atómica sin reintentos", async () => {
    fetchMock.mockResolvedValueOnce(json({
      ok: true,
      orderId: 31,
      orderCode: "ORD-31",
      total: 22600,
      currency: "COP",
      newBalance: 74000,
      items: [],
      deliveryMessage: "Pedido múltiple",
    }));

    await sellInventoryAccounts([
      { accountId: 9336, platformPriceId: 21 },
      { accountId: 9352, platformPriceId: 38 },
    ], 57);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://strbx.com.co/api/admin/inventory/sell");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(init?.body).toBe(JSON.stringify({
      userId: 57,
      items: [
        { accountId: 9336, platformPriceId: 21 },
        { accountId: 9352, platformPriceId: 38 },
      ],
    }));
  });

  it("traduce una falla de CORS/red sin exponer detalles técnicos", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(apiRequest("/admin/platforms")).rejects.toMatchObject({
      status: null,
      message: expect.stringContaining("CORS"),
    });
  });
});
