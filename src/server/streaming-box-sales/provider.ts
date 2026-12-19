import { verifiedDeliverySchema } from "@/server/streaming-box-sales/delivered-reference";
import { z } from "zod";
import { STREAMING_BOX_SALES_OPERATOR_EMAIL } from "@/lib/streaming-box-sales/operator";
import {
  StreamingBoxCodeAutomationError,
  withStreamingBoxAdminSession,
  type StreamingBoxAdminSession,
} from "@/server/streaming-box-codes/automation";

const API_BASE = "https://strbx.com.co/api";
const CRM_ORIGIN = "https://crm.strbx.com.co";

export class StreamingBoxProviderError extends Error {
  constructor(
    readonly code: "not_configured" | "invalid_admin" | "provider_unavailable" | "invalid_response" | "provider_rejected" | "idempotency_unsupported",
    message: string,
    readonly status: number | null = null,
    readonly ambiguous = false
  ) {
    super(message);
    this.name = "StreamingBoxProviderError";
  }
}

function mapCredentialError(error: unknown): never {
  if (error instanceof StreamingBoxCodeAutomationError) {
    const code = error.code === "not_configured" ? "not_configured"
      : error.code === "invalid_admin" ? "invalid_admin"
      : "provider_unavailable";
    throw new StreamingBoxProviderError(code,
      code === "not_configured"
        ? "Configura el acceso administrador en Ajustes → Códigos."
        : code === "invalid_admin"
          ? "No se pudo iniciar la sesión administradora de Streaming Box."
          : "Streaming Box no está disponible en este momento.");
  }
  throw error;
}

async function requestJson<T>(
  session: StreamingBoxAdminSession,
  path: string,
  schema: z.ZodType<T>,
  options: { method?: "GET" | "POST"; body?: unknown; idempotencyKey?: string } = {}
): Promise<T> {
  const method = options.method ?? "GET";
  const headers = new Headers({
    cookie: session.cookie,
    origin: CRM_ORIGIN,
    referer: `${CRM_ORIGIN}/admin/orders`,
  });
  if (options.body !== undefined) headers.set("content-type", "application/json");
  if (options.idempotencyKey) headers.set("Idempotency-Key", options.idempotencyKey);
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new StreamingBoxProviderError(
      "provider_unavailable",
      "Se perdió la conexión con Streaming Box. Repite la misma operación para consultar su resultado.",
      null,
      method === "POST"
    );
  }
  const raw = await response.json().catch(() => null) as unknown;
  if (!response.ok) {
    const body = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const code = typeof body.code === "string" ? body.code : "";
    if (response.status === 401 || response.status === 403) {
      throw new StreamingBoxProviderError("invalid_admin", "El acceso administrador de Streaming Box necesita revisión.", response.status);
    }
    if (code === "idempotency_conflict") {
      throw new StreamingBoxProviderError("provider_rejected", "La clave de esta operación ya está vinculada a otros datos.", response.status, true);
    }
    if (code === "idempotency_result_expired") {
      throw new StreamingBoxProviderError("provider_rejected", "Streaming Box confirmó que la operación ya se procesó; no se volverá a cobrar.", response.status, true);
    }
    if (response.status === 503 && path.includes("operations-capabilities")) {
      throw new StreamingBoxProviderError("idempotency_unsupported", "Streaming Box no confirmó que la protección idempotente esté disponible.", response.status);
    }
    const message = typeof body.message === "string" ? body.message : "Streaming Box rechazó la solicitud.";
    throw new StreamingBoxProviderError("provider_rejected", message, response.status, method === "POST" && response.status >= 500);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new StreamingBoxProviderError("invalid_response", "Streaming Box respondió con datos que no se pudieron validar.", response.status, method === "POST");
  }
  return parsed.data;
}

const objectArray = z.array(z.record(z.string(), z.unknown()));
const userSchema = z.object({
  ok: z.literal(true),
  user: z.object({
    id: z.union([z.number(), z.string()]),
    name: z.string(),
    email: z.string().email(),
    role: z.string(),
    currency: z.string(),
  }).passthrough(),
}).passthrough();
const userPageSchema = z.object({
  items: z.array(z.object({
    id: z.union([z.number(), z.string()]),
    name: z.string().nullable().optional(),
    email: z.string().nullable().optional(),
    role: z.string(),
    status: z.string(),
    balance: z.union([z.number(), z.string()]),
    currency: z.string(),
  }).passthrough()),
  total: z.union([z.number(), z.string()]),
  page: z.union([z.number(), z.string()]),
  totalPages: z.union([z.number(), z.string()]),
}).passthrough();
const inventorySchema = z.object({
  items: objectArray,
  total: z.number(),
  page: z.number(),
  totalPages: z.number(),
}).passthrough();
const capabilitiesSchema = z.object({
  version: z.number(),
  inventorySale: z.boolean(),
  renewal: z.boolean(),
  encryptedReplay: z.boolean(),
});
const saleSchema = z.object({
  ok: z.literal(true),
  orderId: z.number().int().positive(),
  orderCode: z.string().min(1),
  total: z.union([z.number(), z.string()]),
  currency: z.string().length(3),
  items: z.array(z.object({
    subscriptionId: z.number().int().positive(),
    accountId: z.number().int().positive(),
    platformPriceId: z.number().int().positive(),
    purchasedPlatformId: z.number().int().positive(),
    purchasedPlatformName: z.string(),
    deliveredPlatformId: z.number().int().positive(),
    deliveredPlatformName: z.string(),
    usedFallback: z.boolean(),
    durationDays: z.number().int().positive(),
  }).passthrough()).min(1),
  deliveryMessage: z.string().min(1),
  newBalance: z.union([z.number(), z.string()]),
}).passthrough();
const renewalSchema = z.object({
  ok: z.literal(true),
  renewalOrderId: z.number().int().positive(),
  renewalOrderCode: z.string().min(1),
  subscriptionId: z.number().int().positive(),
  deducted: z.union([z.number(), z.string()]),
  currency: z.string().length(3),
  newBalance: z.union([z.number(), z.string()]).nullable(),
  newExpiry: z.string().min(1),
  deliveryMessage: z.string().min(1),
}).passthrough();

async function withSession<T>(organizationId: string, action: (session: StreamingBoxAdminSession) => Promise<T>): Promise<T> {
  try {
    return await withStreamingBoxAdminSession(organizationId, async (session) => {
      if (session.email.trim().toLowerCase() !== STREAMING_BOX_SALES_OPERATOR_EMAIL) {
        throw new StreamingBoxProviderError("invalid_admin", "La cuenta administradora guardada no está autorizada para las ventas del CRM.");
      }
      return action(session);
    });
  } catch (error) {
    return mapCredentialError(error);
  }
}

export async function getOperator(organizationId: string) {
  return withSession(organizationId, async (session) => {
    const result = await requestJson(session, "/auth/me", userSchema);
    if (result.user.role.trim().toLowerCase() !== "admin") {
      throw new StreamingBoxProviderError("invalid_admin", "La cuenta guardada de Streaming Box no tiene rol administrador.");
    }
    return { ...result.user, id: Number(result.user.id) };
  });
}

export async function getCatalog(organizationId: string) {
  return withSession(organizationId, async (session) => {
    const [platforms, prices] = await Promise.all([
      requestJson(session, "/admin/platforms", objectArray),
      requestJson(session, "/admin/prices", objectArray),
    ]);
    return { platforms, prices };
  });
}

/**
 * Carga identidad y catálogo en una sola sesión externa. El modal de venta no
 * necesita autenticar de nuevo por cada lectura del proveedor.
 */
export async function getSalesBootstrap(organizationId: string) {
  return withSession(organizationId, async (session) => {
    const [identity, platforms, prices] = await Promise.all([
      requestJson(session, "/auth/me", userSchema),
      requestJson(session, "/admin/platforms", objectArray),
      requestJson(session, "/admin/prices", objectArray),
    ]);
    if (identity.user.role.trim().toLowerCase() !== "admin") {
      throw new StreamingBoxProviderError("invalid_admin", "La cuenta guardada de Streaming Box no tiene rol administrador.");
    }
    return {
      user: {
        id: Number(identity.user.id),
        name: identity.user.name,
        email: identity.user.email,
        role: identity.user.role,
        currency: identity.user.currency,
      },
      platforms,
      prices,
    };
  });
}

export async function searchUsers(organizationId: string, query: string) {
  return withSession(organizationId, async (session) => {
    const params = new URLSearchParams({ q: query, status: "active", page: "1", limit: "20" });
    const result = await requestJson(session, `/admin/users?${params}`, userPageSchema);
    return { ...result, items: result.items.filter((user) => user.status === "active") };
  });
}

export async function getInventory(organizationId: string, platformId: number, page: number) {
  return withSession(organizationId, async (session) => {
    const params = new URLSearchParams({ platformId: String(platformId), page: String(page), limit: "20" });
    const result = await requestJson(session, `/admin/sales/inventory?${params}`, inventorySchema);
    return {
      ...result,
      items: result.items.map((item) => {
        const email = typeof item.email === "string" && item.email.includes("@") ? item.email : null;
        const [local = "", domain = ""] = email?.split("@", 2) ?? [];
        const maskedEmail = email ? `${local.slice(0, 1)}•••${local.slice(-1)}@${domain}` : null;
        const { email: _email, ...safe } = item;
        return { ...safe, maskedEmail };
      }),
    };
  });
}

export async function getInventoryCount(organizationId: string, platformId: number) {
  const result = await getInventory(organizationId, platformId, 1);
  return result.total;
}

/** Consulta varios conteos con una sola sesión de administrador. */
export async function getInventoryCounts(organizationId: string, platformIds: number[]) {
  return withSession(organizationId, async (session) => {
    const counts: Record<number, number | null> = {};
    let nextPlatformIndex = 0;
    const workers = Array.from({ length: Math.min(platformIds.length, 4) }, async () => {
      while (nextPlatformIndex < platformIds.length) {
        const platformId = platformIds[nextPlatformIndex++];
        if (platformId === undefined) continue;
        const params = new URLSearchParams({ platformId: String(platformId), page: "1", limit: "1" });
        try {
          const result = await requestJson(session, `/admin/sales/inventory?${params}`, inventorySchema);
          counts[platformId] = result.total;
        } catch (error) {
          if (error instanceof StreamingBoxProviderError && error.code === "invalid_admin") throw error;
          counts[platformId] = null;
        }
      }
    });
    await Promise.all(workers);
    return counts;
  });
}

async function requireCapabilities(session: StreamingBoxAdminSession, type: "inventorySale" | "renewal") {
  const capabilities = await requestJson(session, "/admin/crm/operations-capabilities", capabilitiesSchema);
  if (!capabilities[type] || !capabilities.encryptedReplay) {
    throw new StreamingBoxProviderError("idempotency_unsupported", "Streaming Box no tiene activa la protección idempotente requerida.");
  }
}

export async function sellInventory(organizationId: string, input: { userId: number; items: Array<{ accountId: number; platformPriceId: number }>; idempotencyKey: string }) {
  return withSession(organizationId, async (session) => {
    await requireCapabilities(session, "inventorySale");
    return requestJson(session, "/admin/inventory/sell", saleSchema, {
      method: "POST",
      idempotencyKey: input.idempotencyKey,
      body: { userId: input.userId, items: input.items },
    });
  });
}

export async function renewSubscription(organizationId: string, input: { subscriptionId: number; idempotencyKey: string }) {
  return withSession(organizationId, async (session) => {
    await requireCapabilities(session, "renewal");
    return requestJson(session, `/admin/orders/${input.subscriptionId}/renew`, renewalSchema, {
      method: "POST",
      idempotencyKey: input.idempotencyKey,
      body: { deductWallet: true },
    });
  });
}

/** Verifica una entrega histórica sin crear pedidos ni descontar saldo. */
export async function verifyDeliveredOrder(
  organizationId: string,
  reference: { orderCode: string; subscriptionId: number }
) {
  return withSession(organizationId, async (session) => {
    const params = new URLSearchParams({ q: String(reference.subscriptionId), page: "1", limit: "100" });
    const [orders, prices] = await Promise.all([
      requestJson(session, `/admin/orders?${params}`, z.object({
        items: z.array(z.unknown()), total: z.coerce.number().int().nonnegative(),
      }).passthrough()),
      requestJson(session, "/admin/prices", objectArray),
    ]);
    if (orders.total !== orders.items.length) return null;
    const matches = orders.items.flatMap((raw) => {
      const parsed = verifiedDeliverySchema.safeParse(raw);
      return parsed.success && parsed.data.orderId === reference.subscriptionId
        && parsed.data.orderCode.trim().toUpperCase() === reference.orderCode.toUpperCase()
        ? [parsed.data] : [];
    });
    const order = matches.length === 1 ? matches[0] : undefined;
    if (!order || order.status.trim().toLowerCase() !== "active") return null;
    const priceMatches = prices.filter((price) =>
      Number(price.platform_id) === order.platformId &&
      Number(price.duration_id) === order.durationId &&
      Number(price.days) === order.days &&
      String(price.currency).toUpperCase() === order.currency.toUpperCase()
    );
    if (priceMatches.length !== 1) return null;
    const priceId = Number(priceMatches[0]?.id);
    if (!Number.isSafeInteger(priceId) || priceId <= 0) return null;
    return { ...order, platformPriceId: priceId };
  });
}
