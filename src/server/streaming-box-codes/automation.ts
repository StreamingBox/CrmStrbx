import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";

const API_BASE = "https://strbx.com.co/api";
const CRM_ORIGIN = "https://crm.strbx.com.co";

export type StreamingBoxAdminSession = { cookie: string; email: string };

export type StreamingBoxCodeAutomationPublic = {
  configured: boolean;
  enabled: boolean;
  email: string | null;
};

export class StreamingBoxCodeAutomationError extends Error {
  constructor(readonly code: "not_configured" | "invalid_admin" | "provider_unavailable" | "code_unavailable") {
    super(code);
    this.name = "StreamingBoxCodeAutomationError";
  }
}

type CredentialRow = typeof schema.streamingBoxCodeAutomation.$inferSelect;

async function credentialRow(organizationId: string): Promise<CredentialRow | null> {
  const rows = await getDb()
    .select()
    .from(schema.streamingBoxCodeAutomation)
    .where(scoped(schema.streamingBoxCodeAutomation.organizationId, organizationId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getStreamingBoxCodeAutomation(
  organizationId: string
): Promise<StreamingBoxCodeAutomationPublic> {
  const row = await credentialRow(organizationId);
  return {
    configured: Boolean(row),
    enabled: Boolean(row?.enabled),
    email: row?.email ?? null,
  };
}

function sessionCookies(headers: Headers): string {
  const getSetCookie = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  const values = typeof getSetCookie === "function"
    ? getSetCookie.call(headers)
    : (headers.get("set-cookie") ?? "").split(/,\s*(?=[^;,=\s]+=)/g);
  const pairs = values
    .map((value) => value.split(";", 1)[0]?.trim() ?? "")
    .filter((value) => /^[^=;\s]+=/.test(value));
  return pairs.join("; ");
}

async function loginAsAdmin(email: string, password: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: CRM_ORIGIN,
        referer: `${CRM_ORIGIN}/codes`,
      },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new StreamingBoxCodeAutomationError("provider_unavailable");
  }
  const body = await response.json().catch(() => null) as {
    ok?: boolean;
    user?: { role?: string };
  } | null;
  const cookie = sessionCookies(response.headers);
  if (!response.ok || body?.ok !== true || body.user?.role?.trim().toLowerCase() !== "admin" || !cookie) {
    if (cookie) await logoutSession(cookie);
    throw new StreamingBoxCodeAutomationError("invalid_admin");
  }
  return cookie;
}

async function logoutSession(cookie: string): Promise<void> {
  try {
    await fetch(`${API_BASE}/auth/logout`, {
      method: "POST",
      headers: { cookie, origin: CRM_ORIGIN, referer: `${CRM_ORIGIN}/codes` },
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
  } catch {
    // La cookie no se guarda; si el proveedor no responde, su sesión expirará.
  }
}

/**
 * Abre una sesión administrativa efímera usando la credencial cifrada que ya
 * guarda Ajustes → Códigos. La cookie vive solo durante la petición del BFF.
 */
export async function withStreamingBoxAdminSession<T>(
  organizationId: string,
  action: (session: StreamingBoxAdminSession) => Promise<T>
): Promise<T> {
  const row = await credentialRow(organizationId);
  if (!row) throw new StreamingBoxCodeAutomationError("not_configured");
  const password = decryptSecret({
    cipher: row.passwordCipher,
    iv: row.passwordIv,
    tag: row.passwordTag,
  });
  const cookie = await loginAsAdmin(row.email, password);
  try {
    return await action({ cookie, email: row.email });
  } finally {
    await logoutSession(cookie);
  }
}

export async function saveStreamingBoxCodeAutomation(input: {
  organizationId: string;
  email?: string;
  password?: string;
  enabled: boolean;
}): Promise<StreamingBoxCodeAutomationPublic> {
  const existing = await credentialRow(input.organizationId);
  const email = input.email?.trim().toLowerCase();
  const password = input.password;
  const targetEmail = email ?? existing?.email;
  let encrypted: ReturnType<typeof encryptSecret> | null = null;

  if (existing && email && email !== existing.email && !password) {
    throw new StreamingBoxCodeAutomationError("invalid_admin");
  }

  if (password) {
    if (!targetEmail) throw new StreamingBoxCodeAutomationError("invalid_admin");
    const cookie = await loginAsAdmin(targetEmail, password);
    try {
      encrypted = encryptSecret(password);
    } finally {
      // No guardamos la sesión externa; validamos la clave y cerramos la cookie.
      await logoutSession(cookie);
    }
  } else if (!existing) {
    throw new StreamingBoxCodeAutomationError("not_configured");
  }

  const db = getDb();
  const now = new Date();
  if (encrypted) {
    const values = {
      email: targetEmail!,
      passwordCipher: encrypted.cipher,
      passwordIv: encrypted.iv,
      passwordTag: encrypted.tag,
      enabled: input.enabled,
      updatedAt: now,
    };
    await db.insert(schema.streamingBoxCodeAutomation).values({
      id: newId("streamingBoxCodeAutomation"),
      organizationId: input.organizationId,
      ...values,
      createdAt: now,
    }).onDuplicateKeyUpdate({ set: values });
  } else {
    await db.update(schema.streamingBoxCodeAutomation)
      .set({ enabled: input.enabled, updatedAt: now })
      .where(scoped(schema.streamingBoxCodeAutomation.organizationId, input.organizationId));
  }

  return getStreamingBoxCodeAutomation(input.organizationId);
}

export async function deleteStreamingBoxCodeAutomation(organizationId: string): Promise<void> {
  await getDb().delete(schema.streamingBoxCodeAutomation)
    .where(scoped(schema.streamingBoxCodeAutomation.organizationId, organizationId));
}

export async function requestNetflixCode(organizationId: string, subscriptionId: number): Promise<string> {
  const row = await credentialRow(organizationId);
  if (!row?.enabled) throw new StreamingBoxCodeAutomationError("not_configured");
  const password = decryptSecret({
    cipher: row.passwordCipher,
    iv: row.passwordIv,
    tag: row.passwordTag,
  });
  const cookie = await loginAsAdmin(row.email, password);

  try {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/codes/netflix/request`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
          origin: CRM_ORIGIN,
          referer: `${CRM_ORIGIN}/codes`,
        },
        body: JSON.stringify({ orderNumber: String(subscriptionId), action: "temporary" }),
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      // Un fallo de red es incierto: no se vuelve a pedir el código.
      throw new StreamingBoxCodeAutomationError("provider_unavailable");
    }
    const body = await response.json().catch(() => null) as { ok?: boolean; code?: unknown } | null;
    if (!response.ok || body?.ok !== true || typeof body.code !== "string" || !/^\d{4,8}$/.test(body.code.trim())) {
      throw new StreamingBoxCodeAutomationError("code_unavailable");
    }
    return body.code.trim();
  } finally {
    await logoutSession(cookie);
  }
}

/**
 * Confirma en el historial administrativo que la suscripción del recordatorio
 * pertenece al pedido esperado y sigue activa. Usa la credencial administrativa
 * cifrada ya guardada; la bandera `enabled` solo controla la solicitud de códigos.
 * Devuelve false únicamente cuando la API confirma que no existe o no está activa.
 */
export async function streamingBoxOrderIsActive(input: {
  organizationId: string;
  orderId: number;
  orderCode: string;
  subscriptionId: number;
}): Promise<boolean> {
  const row = await credentialRow(input.organizationId);
  if (!row) throw new StreamingBoxCodeAutomationError("not_configured");

  const password = decryptSecret({
    cipher: row.passwordCipher,
    iv: row.passwordIv,
    tag: row.passwordTag,
  });
  const cookie = await loginAsAdmin(row.email, password);

  try {
    const query = new URLSearchParams({
      q: String(input.subscriptionId),
      page: "1",
      limit: "100",
    });
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/admin/orders?${query}`, {
        headers: { cookie, origin: CRM_ORIGIN, referer: `${CRM_ORIGIN}/admin/orders` },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new StreamingBoxCodeAutomationError("provider_unavailable");
    }

    if (!response.ok) {
      throw new StreamingBoxCodeAutomationError(
        response.status === 401 || response.status === 403 ? "invalid_admin" : "provider_unavailable"
      );
    }

    const payload = await response.json().catch(() => null) as {
      items?: unknown;
      total?: unknown;
    } | null;
    if (!payload || !Array.isArray(payload.items)) {
      throw new StreamingBoxCodeAutomationError("provider_unavailable");
    }

    const items = payload.items.filter(
      (item): item is Record<string, unknown> => typeof item === "object" && item !== null
    );
    const matches = items.filter((item) => Number(item.orderId) === input.subscriptionId);
    if (matches.length === 0) {
      const total = Number(payload.total);
      if (!Number.isSafeInteger(total) || total !== items.length) {
        throw new StreamingBoxCodeAutomationError("provider_unavailable");
      }
      return false;
    }
    if (matches.length !== 1) throw new StreamingBoxCodeAutomationError("provider_unavailable");

    const order = matches[0]!;
    if (
      Number(order.purchaseOrderId) !== input.orderId ||
      typeof order.orderCode !== "string" ||
      !input.orderCode.trim() ||
      order.orderCode.trim().toLocaleLowerCase("en-US") !== input.orderCode.trim().toLocaleLowerCase("en-US")
    ) {
      throw new StreamingBoxCodeAutomationError("provider_unavailable");
    }

    const status = typeof order.status === "string" ? order.status.trim().toLowerCase() : "";
    if (status === "active") return true;
    if (["expired", "cancelled", "pending"].includes(status)) return false;
    throw new StreamingBoxCodeAutomationError("provider_unavailable");
  } finally {
    await logoutSession(cookie);
  }
}
