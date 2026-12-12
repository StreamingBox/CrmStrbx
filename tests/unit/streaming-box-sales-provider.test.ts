import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/streaming-box-sales/operator", () => ({
  STREAMING_BOX_SALES_OPERATOR_EMAIL: "sales-admin@example.invalid",
}));
vi.mock("@/server/streaming-box-codes/automation", () => ({
  StreamingBoxCodeAutomationError: class StreamingBoxCodeAutomationError extends Error {
    code = "provider_unavailable";
  },
  withStreamingBoxAdminSession: async (_organizationId: string, callback: (session: { cookie: string; email: string }) => Promise<unknown>) =>
    callback({ cookie: "fixture-session=private", email: "sales-admin@example.invalid" }),
}));

import { getInventory, getSalesBootstrap, renewSubscription, sellInventory, StreamingBoxProviderError } from "@/server/streaming-box-sales/provider";

const capabilities = { version: 1, inventorySale: true, renewal: true, encryptedReplay: true };
const saleResponse = {
  ok: true,
  orderId: 901,
  orderCode: "ORD-TEST-901",
  total: 8000,
  currency: "COP",
  items: [{
    subscriptionId: 71,
    accountId: 81,
    platformPriceId: 91,
    purchasedPlatformId: 1,
    purchasedPlatformName: "Plataforma prueba",
    deliveredPlatformId: 1,
    deliveredPlatformName: "Plataforma prueba",
    usedFallback: false,
    durationDays: 30,
  }],
  deliveryMessage: "Entrega ficticia para prueba",
  newBalance: 12000,
};

function installFetch(responses: unknown[]) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    const value = responses.shift();
    if (value instanceof Response) return value;
    return new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
  }));
  return calls;
}

describe("adaptador seguro de ventas Streaming Box", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("exige la capacidad idempotente y envía la misma clave a la ruta de venta", async () => {
    const calls = installFetch([capabilities, saleResponse]);
    const result = await sellInventory("org_fixture", {
      userId: 20,
      items: [{ accountId: 81, platformPriceId: 91 }],
      idempotencyKey: "crm-sale:1234567890abcd",
    });

    expect(result.orderCode).toBe("ORD-TEST-901");
    expect(calls).toHaveLength(2);
    expect(calls[1]?.url).toBe("https://strbx.com.co/api/admin/inventory/sell");
    expect(new Headers(calls[1]?.init?.headers).get("Idempotency-Key")).toBe("crm-sale:1234567890abcd");
    expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({ userId: 20, items: [{ accountId: 81, platformPriceId: 91 }] });
    expect(JSON.stringify(result)).not.toContain("fixture-session");
  });

  it("no intenta cobrar si la API no confirma replay cifrado", async () => {
    const calls = installFetch([{ ...capabilities, encryptedReplay: false }]);
    await expect(sellInventory("org_fixture", {
      userId: 20,
      items: [{ accountId: 81, platformPriceId: 91 }],
      idempotencyKey: "crm-sale:1234567890abcd",
    })).rejects.toBeInstanceOf(StreamingBoxProviderError);
    expect(calls).toHaveLength(1);
  });

  it("renueva la suscripción indicada con clave idempotente y sin elegir inventario", async () => {
    const calls = installFetch([capabilities, {
      ok: true,
      renewalOrderId: 902,
      renewalOrderCode: "RENO-TEST-902",
      subscriptionId: 71,
      deducted: 7000,
      currency: "COP",
      newBalance: 5000,
      newExpiry: "2027-01-10",
      deliveryMessage: "Renovación ficticia",
    }]);
    const result = await renewSubscription("org_fixture", {
      subscriptionId: 71,
      idempotencyKey: "crm-renew:1234567890abcd",
    });

    expect(result.subscriptionId).toBe(71);
    expect(calls[1]?.url).toBe("https://strbx.com.co/api/admin/orders/71/renew");
    expect(new Headers(calls[1]?.init?.headers).get("Idempotency-Key")).toBe("crm-renew:1234567890abcd");
    expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({ deductWallet: true });
  });

  it("enmascara el correo de inventario antes de devolverlo al CRM", async () => {
    installFetch([{
      items: [{ id: 81, platform_id: 1, platform_name: "Plataforma prueba", status: "available", email: "cliente-secreto@example.invalid" }],
      total: 1,
      page: 1,
      totalPages: 1,
    }]);
    const result = await getInventory("org_fixture", 1, 1);
    expect(result.items[0]).not.toHaveProperty("email");
    expect(result.items[0]?.maskedEmail).toContain("@example.invalid");
    expect(JSON.stringify(result)).not.toContain("cliente-secreto");
  });

  it("valida operador y carga catálogo con una sola sesión externa", async () => {
    const calls = installFetch([
      { ok: true, user: { id: 20, name: "Operador", email: "sales-admin@example.invalid", role: "admin", currency: "COP", password: "no-exponer" } },
      [{ id: 1, name: "Disney", is_active: true }],
      [{ id: 21, platform_id: 1, platform_name: "Disney", days: 30, price: 12000, currency: "COP", is_active: true }],
    ]);

    const result = await getSalesBootstrap("org_fixture");

    expect(result.user).toEqual({ id: 20, name: "Operador", email: "sales-admin@example.invalid", role: "admin", currency: "COP" });
    expect(calls.map(({ url }) => new URL(url).pathname)).toEqual([
      "/api/auth/me", "/api/admin/platforms", "/api/admin/prices",
    ]);
    expect(calls).toHaveLength(3);
    expect(calls.every(({ init }) => new Headers(init?.headers).get("cookie") === "fixture-session=private")).toBe(true);
    expect(JSON.stringify(result)).not.toContain("no-exponer");
  });
});
