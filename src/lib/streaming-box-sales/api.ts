const API_BASE = "https://strbx.com.co/api";

type ApiOptions = RequestInit & {
  headers?: HeadersInit;
  /** Solo códigos: el 401 de requireAuth ocurre antes de reservar/consultar. */
  retryCodeAfterUnauthorized?: boolean;
};

export class StreamingBoxApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null
  ) {
    super(message);
    this.name = "StreamingBoxApiError";
  }
}

export type StreamingBoxUser = {
  id: number | string;
  name: string;
  email: string;
  role: string;
  status: string;
  balance: number | string;
  currency: string;
};

export type StreamingBoxSession = {
  user: Pick<StreamingBoxUser, "id" | "name" | "email" | "role" | "currency">;
};

export type StreamingBoxPlatform = {
  id: number;
  name: string;
  is_active?: boolean | number | string;
  status?: string;
};

export type StreamingBoxPrice = {
  id: number;
  platform_id: number;
  platform_name: string;
  duration_id: number;
  duration_name: string;
  days: number;
  price: number | string;
  currency: string;
  is_active: boolean | number | string;
};

export type StreamingBoxInventoryAccount = {
  id: number;
  platform_id: number;
  platform_name: string;
  status: string;
  sale_priority: boolean;
  used_fallback: boolean;
  maskedEmail: string | null;
};

export type StreamingBoxSaleResult = {
  ok: boolean;
  orderId: number;
  orderCode: string;
  subscriptionId?: number;
  total?: number | string;
  currency?: string;
  items?: Array<{
    subscriptionId: number;
    accountId: number;
    platformPriceId: number;
    purchasedPlatformId: number;
    purchasedPlatformName: string;
    deliveredPlatformId: number;
    deliveredPlatformName: string;
    usedFallback: boolean;
  }>;
  deliveredPlatformId?: number;
  deliveredPlatformName?: string;
  usedFallback?: boolean;
  deliveryMessage: string;
  newBalance: number | string;
};

export type StreamingBoxRenewalResult = {
  ok: boolean;
  renewalOrderId: number;
  renewalOrderCode: string;
  deducted: number | string;
  currency: string;
  newBalance: number | string | null;
  newExpiry: string;
  deliveryMessage: string;
};

export type StreamingBoxSalesOperationResult = {
  state: "requested" | "external_charged" | "sending" | "delivery_unknown" | "message_sent" | "recorded" | "needs_review" | "failed";
  operationId: string;
  alreadyCompleted?: boolean;
  message?: string;
  orderId?: number;
  orderCode?: string;
  total?: number;
  currency?: string;
  newBalance?: number | string | null;
  newExpiry?: string;
  messageId?: string;
  reminders?: Array<{ subscriptionId: number; remindOn: string; expiresOn: string }>;
  deliveryMessage?: string;
  items?: Array<{
    subscriptionId: number;
    accountId: number;
    platformPriceId: number;
    purchasedPlatformId: number;
    purchasedPlatformName: string;
    deliveredPlatformId: number;
    deliveredPlatformName: string;
    usedFallback: boolean;
    durationDays: number;
  }>;
};

async function crmRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    const headers = new Headers(options.headers);
    if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    response = await fetch(path, { ...options, headers, credentials: "same-origin", cache: "no-store" });
  } catch {
    throw new StreamingBoxApiError("No se pudo conectar con el CRM para consultar Streaming Box.");
  }
  const data = await response.json().catch(() => ({})) as {
    error?: { message?: unknown };
    message?: unknown;
  };
  if (!response.ok && response.status !== 202) {
    const message = typeof data.error?.message === "string" ? data.error.message
      : typeof data.message === "string" ? data.message : `El CRM respondió ${response.status}.`;
    throw new StreamingBoxApiError(message, response.status);
  }
  return data as T;
}

export async function currentSalesOperator() {
  return crmRequest<StreamingBoxSession>("/api/streaming-box-sales/session");
}

export async function searchSalesUsers(query: string) {
  const params = new URLSearchParams({ q: query });
  const page = await crmRequest<Page<StreamingBoxUser>>(`/api/streaming-box-sales/users?${params}`);
  return page.items;
}

export async function getSalesPlatforms() {
  const catalog = await crmRequest<{ platforms: Record<string, unknown>[] }>("/api/streaming-box-sales/catalog");
  return catalog.platforms.map((platform) => ({
    id: Number(platform.id),
    name: String(platform.name || ""),
    is_active: platform.is_active as StreamingBoxPlatform["is_active"],
    status: typeof platform.status === "string" ? platform.status : undefined,
  } satisfies StreamingBoxPlatform));
}

export async function getSalesCatalog() {
  const catalog = await crmRequest<{ platforms: Record<string, unknown>[]; prices: Record<string, unknown>[] }>("/api/streaming-box-sales/catalog");
  return {
    platforms: catalog.platforms.map((platform) => ({
      id: Number(platform.id),
      name: String(platform.name || ""),
      is_active: platform.is_active as StreamingBoxPlatform["is_active"],
      status: typeof platform.status === "string" ? platform.status : undefined,
    } satisfies StreamingBoxPlatform)),
    prices: catalog.prices.map((price) => ({
      id: Number(price.id),
      platform_id: Number(price.platform_id),
      platform_name: String(price.platform_name || ""),
      duration_id: Number(price.duration_id),
      duration_name: String(price.duration_name || ""),
      days: Number(price.days),
      price: price.price as number | string,
      currency: String(price.currency || "COP"),
      is_active: price.is_active as StreamingBoxPrice["is_active"],
    } satisfies StreamingBoxPrice)),
  };
}

export async function getSalesBootstrap() {
  const data = await crmRequest<{
    user: StreamingBoxSession["user"];
    platforms: Record<string, unknown>[];
    prices: Record<string, unknown>[];
  }>("/api/streaming-box-sales/bootstrap");
  return {
    user: data.user,
    platforms: data.platforms.map((platform) => ({
      id: Number(platform.id),
      name: String(platform.name || ""),
      is_active: platform.is_active as StreamingBoxPlatform["is_active"],
      status: typeof platform.status === "string" ? platform.status : undefined,
    } satisfies StreamingBoxPlatform)),
    prices: data.prices.map((price) => ({
      id: Number(price.id),
      platform_id: Number(price.platform_id),
      platform_name: String(price.platform_name || ""),
      duration_id: Number(price.duration_id),
      duration_name: String(price.duration_name || ""),
      days: Number(price.days),
      price: price.price as number | string,
      currency: String(price.currency || "COP"),
      is_active: price.is_active as StreamingBoxPrice["is_active"],
    } satisfies StreamingBoxPrice)),
  };
}

export async function getSalesPrices() {
  const catalog = await crmRequest<{ prices: Record<string, unknown>[] }>("/api/streaming-box-sales/catalog");
  return catalog.prices.map((price) => ({
    id: Number(price.id),
    platform_id: Number(price.platform_id),
    platform_name: String(price.platform_name || ""),
    duration_id: Number(price.duration_id),
    duration_name: String(price.duration_name || ""),
    days: Number(price.days),
    price: price.price as number | string,
    currency: String(price.currency || "COP"),
    is_active: price.is_active as StreamingBoxPrice["is_active"],
  } satisfies StreamingBoxPrice));
}

export async function getSalesInventory(platformId: number, pageNumber = 1) {
  const params = new URLSearchParams({ platformId: String(platformId), page: String(pageNumber) });
  const page = await crmRequest<Page<Record<string, unknown>>>(`/api/streaming-box-sales/inventory?${params}`);
  return {
    total: Number(page.total),
    page: Number(page.page),
    totalPages: Number(page.totalPages),
    items: page.items.map((item) => ({
      id: Number(item.id),
      platform_id: Number(item.platform_id),
      platform_name: String(item.platform_name || ""),
      status: String(item.status || ""),
      sale_priority: apiBoolean(item.sale_priority),
      used_fallback: apiBoolean(item.used_fallback),
      maskedEmail: typeof item.maskedEmail === "string" ? item.maskedEmail : null,
    } satisfies StreamingBoxInventoryAccount)),
  };
}

export async function getSalesInventoryCount(platformId: number) {
  return (await getSalesInventory(platformId, 1)).total;
}

export async function getSalesInventoryCounts(platformIds: number[]) {
  const data = await crmRequest<{ counts: Record<string, number | null> }>("/api/streaming-box-sales/inventory-counts", {
    method: "POST",
    body: JSON.stringify({ platformIds }),
  });
  return Object.fromEntries(Object.entries(data.counts).map(([id, count]) => {
    const numericId = Number(id);
    return [numericId, typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null];
  })) as Record<number, number | null>;
}

export async function sellAccountsThroughCrm(input: {
  items: StreamingBoxSaleSelection[];
  userId: number | string;
  idempotencyKey: string;
  conversationId?: string;
}) {
  const path = input.conversationId
    ? `/api/conversations/${encodeURIComponent(input.conversationId)}/streaming-box-sales/operations`
    : "/api/streaming-box-sales/operations";
  return crmRequest<StreamingBoxSalesOperationResult>(path, {
    method: "POST",
    headers: { "Idempotency-Key": input.idempotencyKey },
    body: JSON.stringify({ type: "sale", userId: Number(input.userId), items: input.items }),
  });
}

export async function renewThroughCrm(input: {
  conversationId: string;
  subscriptionId: number;
  idempotencyKey: string;
}) {
  return crmRequest<StreamingBoxSalesOperationResult>(
    `/api/conversations/${encodeURIComponent(input.conversationId)}/streaming-box-sales/operations`,
    {
      method: "POST",
      headers: { "Idempotency-Key": input.idempotencyKey },
      body: JSON.stringify({ type: "renewal", subscriptionId: input.subscriptionId }),
    }
  );
}

function apiBoolean(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") {
    return value.trim().toLowerCase() === "true" || value.trim() === "1";
  }
  return false;
}

export function inventoryUsesFallback(
  account: Pick<StreamingBoxInventoryAccount, "platform_id" | "used_fallback">,
  requestedPlatformId: number
): boolean {
  return account.used_fallback || Number(account.platform_id) !== requestedPlatformId;
}

/** Asigna una cuenta disponible al azar, excepto si hay una selección manual vigente. */
export function chooseInventoryAccount(
  accounts: readonly StreamingBoxInventoryAccount[],
  requestedPlatformId: number,
  excludedAccountIds: readonly number[] = [],
  selectedAccountId?: string
): StreamingBoxInventoryAccount | null {
  const excluded = new Set(excludedAccountIds);
  const available = accounts.filter((account) => !excluded.has(account.id));
  const selected = selectedAccountId
    ? available.find((account) => String(account.id) === selectedAccountId)
    : undefined;
  if (selected) return selected;

  const directStock = available.filter((account) => !inventoryUsesFallback(account, requestedPlatformId));
  const candidates = directStock.length > 0 ? directStock : available;
  if (candidates.length === 0) return null;
  return candidates[Math.floor(Math.random() * candidates.length)] ?? null;
}

export function sortInventoryAccounts(
  accounts: readonly StreamingBoxInventoryAccount[],
  requestedPlatformId: number
): StreamingBoxInventoryAccount[] {
  return [...accounts].sort((left, right) =>
    Number(inventoryUsesFallback(left, requestedPlatformId)) - Number(inventoryUsesFallback(right, requestedPlatformId)) ||
    Number(right.sale_priority) - Number(left.sale_priority) ||
    left.id - right.id
  );
}

type Page<T> = { items: T[]; total: number; page: number; totalPages: number };

let refreshInFlight: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

export async function apiRequest<T>(
  path: string,
  options: ApiOptions = {},
  retryAfterRefresh = true
): Promise<T> {
  const { retryCodeAfterUnauthorized = false, ...requestOptions } = options;
  let response: Response;
  try {
    const headers = new Headers(requestOptions.headers);
    if (requestOptions.body && !(requestOptions.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    response = await fetch(`${API_BASE}${path}`, {
      ...requestOptions,
      credentials: "include",
      cache: "no-store",
      headers,
    });
  } catch {
    throw new StreamingBoxApiError(
      "No se pudo conectar con Streaming Box. Revisa que la API esté disponible y permita el origen https://crm.strbx.com.co (CORS)."
    );
  }

  const canRefresh =
    response.status === 401 &&
    retryAfterRefresh &&
    path !== "/auth/login" &&
    path !== "/auth/refresh" &&
    path !== "/auth/logout" &&
    (requestOptions.method?.toUpperCase() !== "POST" || (
      retryCodeAfterUnauthorized && /^\/codes\/[a-z0-9-]+\/request$/.test(path)
    ));
  if (canRefresh && (await refreshSession())) {
    return apiRequest<T>(path, options, false);
  }

  const data = (await response.json().catch(() => ({}))) as {
    message?: unknown;
  };
  if (!response.ok) {
    const message =
      typeof data.message === "string" && data.message.trim()
        ? data.message
        : `La API respondió ${response.status}.`;
    throw new StreamingBoxApiError(message, response.status);
  }
  return data as T;
}

export function login(email: string, password: string) {
  return apiRequest<{ ok: boolean; user: StreamingBoxSession["user"] }>(
    "/auth/login",
    { method: "POST", body: JSON.stringify({ email, password }) },
    false
  );
}

export function currentUser() {
  return apiRequest<StreamingBoxSession>("/auth/me");
}

export function logout() {
  return apiRequest<{ ok: boolean }>("/auth/logout", { method: "POST" }, false);
}

export async function searchUsers(query: string) {
  const params = new URLSearchParams({ q: query, status: "active", page: "1", limit: "20" });
  const page = await apiRequest<Page<StreamingBoxUser>>(`/admin/users?${params}`);
  return page.items
    .filter((user) => user.status === "active")
    .map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      balance: user.balance,
      currency: user.currency,
    }));
}

export async function getPlatforms() {
  const platforms = await apiRequest<Record<string, unknown>[]>("/admin/platforms");
  return platforms.map((platform) => ({
    id: Number(platform.id),
    name: String(platform.name || ""),
    is_active: platform.is_active as StreamingBoxPlatform["is_active"],
    status: typeof platform.status === "string" ? platform.status : undefined,
  } satisfies StreamingBoxPlatform));
}

export async function getPrices() {
  const prices = await apiRequest<Record<string, unknown>[]>("/admin/prices");
  return prices.map((price) => ({
    id: Number(price.id),
    platform_id: Number(price.platform_id),
    platform_name: String(price.platform_name || ""),
    duration_id: Number(price.duration_id),
    duration_name: String(price.duration_name || ""),
    days: Number(price.days),
    price: price.price as number | string,
    currency: String(price.currency || "COP"),
    is_active: price.is_active as StreamingBoxPrice["is_active"],
  } satisfies StreamingBoxPrice));
}

function maskEmail(value: unknown): string | null {
  if (typeof value !== "string" || !value.includes("@")) return null;
  const [local = "", domain = ""] = value.split("@", 2);
  const visible = local.length <= 2 ? `${local.slice(0, 1)}…` : `${local.slice(0, 1)}•••${local.slice(-1)}`;
  return `${visible}@${domain}`;
}

export async function getAvailableInventory(platformId: number, pageNumber = 1) {
  const params = new URLSearchParams({
    platformId: String(platformId),
    page: String(pageNumber),
    limit: "20",
  });
  const page = await apiRequest<Page<Record<string, unknown>>>(`/admin/sales/inventory?${params}`);
  return {
    total: page.total,
    page: page.page,
    totalPages: page.totalPages,
    items: page.items.map((item) => ({
      id: Number(item.id),
      platform_id: Number(item.platform_id),
      platform_name: String(item.platform_name || ""),
      status: String(item.status || ""),
      sale_priority: apiBoolean(item.sale_priority),
      used_fallback: apiBoolean(item.used_fallback),
      maskedEmail: maskEmail(item.email),
    } satisfies StreamingBoxInventoryAccount)),
  };
}

export async function getAvailableInventoryCount(platformId: number) {
  const params = new URLSearchParams({
    platformId: String(platformId),
    page: "1",
    limit: "1",
  });
  const page = await apiRequest<Page<Record<string, unknown>>>(`/admin/sales/inventory?${params}`);
  const total = Number(page.total);
  if (!Number.isFinite(total) || total < 0) {
    throw new StreamingBoxApiError("Streaming Box devolvió un conteo de inventario inválido.");
  }
  return total;
}

export function sellInventoryAccount(
  accountId: number,
  userId: number | string,
  platformPriceId: number
) {
  // No reintentar ventas automáticamente, ni siquiera tras un 401: si hay un
  // resultado ambiguo, el operador debe verificar Pedidos antes de repetir.
  return apiRequest<StreamingBoxSaleResult>(
    `/admin/inventory/${accountId}/sell`,
    {
      method: "POST",
      body: JSON.stringify({ userId, platformPriceId }),
    },
    false
  );
}

export type StreamingBoxSaleSelection = {
  accountId: number;
  platformPriceId: number;
};

export function sellInventoryAccounts(
  items: StreamingBoxSaleSelection[],
  userId: number | string
) {
  // This is a single atomic sale write. Never replay it after an auth, network,
  // or server error; the operator must inspect the order when its result is uncertain.
  return apiRequest<StreamingBoxSaleResult>(
    "/admin/inventory/sell",
    {
      method: "POST",
      body: JSON.stringify({ userId, items }),
    },
    false
  );
}

/** Renueva el pedido existente en Streaming Box; no asigna ni consume inventario nuevo. */
export function renewOrder(subscriptionId: number) {
  return apiRequest<StreamingBoxRenewalResult>(
    `/admin/orders/${subscriptionId}/renew`,
    { method: "POST", body: JSON.stringify({ deductWallet: true }) },
    false
  );
}
