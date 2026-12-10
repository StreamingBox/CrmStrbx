import { getEnv } from "@/lib/env";
import { z } from "zod";

export type WhatsappRustState = "disconnected" | "starting" | "qr" | "ready" | "auth_failure";

export type WhatsappRustSnapshot = {
  state: WhatsappRustState;
  qr: string | null;
  phone: string | null;
  error: string | null;
};

export class WhatsappRustError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WhatsappRustError";
  }
}

export function whatsappRustEnabled(): boolean {
  return getEnv().WHATSAPP_RUST_ENABLED === "on";
}

export function whatsappRustConfigured(): boolean {
  const env = getEnv();
  const apiToken = env.WHATSAPP_RUST_API_TOKEN?.trim() ?? "";
  const crmToken = env.WHATSAPP_RUST_CRM_TOKEN?.trim() ?? "";
  return serviceConfig() !== null && crmToken.length >= 32 && apiToken !== crmToken;
}

function serviceConfig() {
  const env = getEnv();
  const baseUrl = env.WHATSAPP_RUST_URL?.trim().replace(/\/$/, "");
  const token = env.WHATSAPP_RUST_API_TOKEN?.trim();
  if (env.WHATSAPP_RUST_ENABLED !== "on" || !baseUrl || !token || token.length < 32) return null;
  return { baseUrl, token };
}

export async function callWhatsappRust<T>(
  path: "/status" | "/connect" | "/stop" | "/send" | "/send-media",
  method: "GET" | "POST",
  body?: unknown
): Promise<T> {
  const config = serviceConfig();
  if (!config) {
    throw new WhatsappRustError("El conector sin Chromium no está habilitado en el servidor.");
  }
  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${config.token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      // El servicio espera hasta 25 s a WhatsApp; cortar antes puede marcar
      // como fallido un mensaje que sí termina entregándose.
      signal: AbortSignal.timeout(path === "/send-media" ? 100_000 : path === "/send" ? 30_000 : 5_000),
    });
  } catch {
    throw new WhatsappRustError("El servicio de la línea sin Chromium no responde.");
  }
  if (!response.ok) {
    throw new WhatsappRustError(
      response.status === 401
        ? "No se pudo autenticar el servicio de la línea."
        : "El servicio de la línea no pudo completar la operación."
    );
  }
  return (await response.json()) as T;
}

export async function sendWhatsappRustMedia(input: {
  accountId: string; recipient: string; kind: string; mimeType: string;
  fileName?: string; caption?: string; dataBase64: string;
}): Promise<string> {
  const result = await callWhatsappRust<unknown>("/send-media", "POST", input);
  const parsed = z.object({ messageId: z.string().min(1) }).safeParse(result);
  if (!parsed.success) throw new WhatsappRustError("El servicio no confirmó el envío del archivo.");
  return parsed.data.messageId;
}

const snapshotSchema = z.object({
  state: z.enum(["disconnected", "starting", "qr", "ready", "auth_failure"]),
  qr: z.string().nullable(),
  phone: z.string().nullable(),
  error: z.string().nullable(),
}).strict();

export async function getWhatsappRustSnapshot(): Promise<WhatsappRustSnapshot> {
  const result = await callWhatsappRust<unknown>("/status", "GET");
  const parsed = snapshotSchema.safeParse(result);
  if (!parsed.success) {
    throw new WhatsappRustError("El servicio devolvió un estado de conexión inválido.");
  }
  return parsed.data;
}

export async function sendWhatsappRustText(input: {
  accountId: string;
  recipient: string;
  text: string;
}): Promise<string> {
  const result = await callWhatsappRust<unknown>("/send", "POST", input);
  const parsed = z.object({ messageId: z.string().min(1) }).safeParse(result);
  if (!parsed.success) {
    throw new WhatsappRustError("El servicio no confirmó el envío del mensaje.");
  }
  return parsed.data.messageId;
}
