import { getEnv } from "@/lib/env";
import { randomBytes } from "node:crypto";
import { claveMensajeWhatsappRust, idMensajeRust } from "@/server/whatsapp-rust/identidad";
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

const lineasSchema = z.record(z.string().regex(/^waweb_[a-z0-9]+$/), z.object({
  url: z.string().url().refine((url) => /^http:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(url)),
  phone: z.string().regex(/^\d{8,15}$/),
}).strict());

export function lineasWhatsappRust() {
  const raw = getEnv().WHATSAPP_RUST_LINES;
  if (!raw) return {};
  try {
    const result = lineasSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : {};
  } catch {
    return {};
  }
}

export function lineaWhatsappRustConfigurada(accountId: string, phone: string | null): boolean {
  const linea = lineasWhatsappRust()[accountId];
  return Boolean(linea && phone?.replace(/\D/g, "") === linea.phone);
}

/** Valida las líneas Rust de producción sin exponer credenciales al navegador. */
export function whatsappRustAccountConfigured(accountId: string, phone: string | null): boolean {
  return accountId === "waweb_rust_pilot"
    ? whatsappRustConfigured()
    : lineaWhatsappRustConfigurada(accountId, phone);
}

function serviceConfig(accountId?: string) {
  const env = getEnv();
  const linea = accountId ? lineasWhatsappRust()[accountId] : undefined;
  const baseUrl = (linea?.url ?? (!accountId || accountId === "waweb_rust_pilot"
    ? env.WHATSAPP_RUST_URL : undefined))?.trim().replace(/\/$/, "");
  const token = (linea ? env.WHATSAPP_RUST_LINES_API_TOKEN : env.WHATSAPP_RUST_API_TOKEN)?.trim();
  if (env.WHATSAPP_RUST_ENABLED !== "on" || !baseUrl || !token || token.length < 32) return null;
  return { baseUrl, token };
}

export async function callWhatsappRust<T>(
  path: "/status" | "/connect" | "/stop" | "/send" | "/send-media" | "/send-status" | "/react" | "/mark-read" | "/profile-picture",
  method: "GET" | "POST",
  body?: unknown,
  accountId?: string
): Promise<T> {
  const config = serviceConfig(accountId);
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
      signal: AbortSignal.timeout(path === "/send-media" || path === "/send-status" ? 100_000 : path === "/send" || path === "/react" || path === "/mark-read" ? 30_000 : path === "/profile-picture" ? 12_000 : 5_000),
    });
  } catch {
    throw new WhatsappRustError("El servicio de la línea sin Chromium no responde.");
  }
  if (!response.ok) {
    if (path === "/send-status") {
      const payload = await response.json().catch(() => null) as { error?: unknown } | null;
      const code = typeof payload?.error === "string" ? payload.error : "";
      const message = code === "status_audience_unknown"
        ? "WhatsApp todavía no sincroniza la privacidad de estados de esta línea. Abre WhatsApp en el teléfono y vuelve a intentar."
        : code === "status_audience_empty"
          ? "No hay destinatarios disponibles dentro de la privacidad actual de estados."
          : code === "status_audience_unsupported"
            ? "La privacidad de estados está en «Mejores amigos», que esta línea aún no permite publicar desde el CRM."
            : code === "line_not_ready"
              ? "La línea de WhatsApp ya no está conectada. Actualiza la página e intenta de nuevo."
              : "WhatsApp no pudo publicar el estado. Revisa la conexión de la línea e intenta de nuevo.";
      throw new WhatsappRustError(message);
    }
    throw new WhatsappRustError(
      response.status === 401
        ? "No se pudo autenticar el servicio de la línea."
        : "El servicio de la línea no pudo completar la operación."
    );
  }
  return (await response.json()) as T;
}

/** Consulta una foto desde la sesión Rust; la URL se cachea en el CRM antes de mostrarse. */
export async function getWhatsappRustProfilePictureUrl(input: {
  accountId: string;
  remoteJid: string;
}): Promise<string | null> {
  const result = await callWhatsappRust<unknown>("/profile-picture", "POST", {
    remoteJid: input.remoteJid,
  }, input.accountId);
  const parsed = z.object({ url: z.string().url().nullable() }).safeParse(result);
  if (!parsed.success) {
    throw new WhatsappRustError("El servicio devolvió una foto de perfil inválida.");
  }
  return parsed.data.url;
}

/** Sincroniza el leído en WhatsApp y emite los recibos de los mensajes pendientes. */
export async function markWhatsappRustChatRead(input: {
  accountId: string;
  remoteJid: string;
  messages: Array<{ remoteJid: string; id: string; participant: string | null }>;
}): Promise<void> {
  const result = await callWhatsappRust<unknown>("/mark-read", "POST", input, input.accountId);
  if (!z.object({ ok: z.literal(true) }).safeParse(result).success) {
    throw new WhatsappRustError("El servicio no confirmó que el chat quedó leído.");
  }
}

/** Envía, reemplaza o quita una reacción por la misma sesión Rust del chat. */
export async function reactWhatsappRustMessage(input: {
  accountId: string;
  waMessageId: string;
  emoji: string;
}): Promise<void> {
  const key = claveMensajeWhatsappRust(input.waMessageId);
  if (!key || key.accountId !== input.accountId) {
    throw new WhatsappRustError("Este mensaje no pertenece a la línea de WhatsApp de esta conversación.");
  }
  const result = await callWhatsappRust<unknown>("/react", "POST", {
    accountId: input.accountId,
    remoteJid: key.jid.replace(/@c\.us$/, "@s.whatsapp.net"),
    messageId: key.id,
    fromMe: key.fromMe,
    participant: key.participant?.replace(/@c\.us$/, "@s.whatsapp.net") ?? null,
    emoji: input.emoji,
  }, input.accountId);
  if (!z.object({ ok: z.literal(true) }).safeParse(result).success) {
    throw new WhatsappRustError("El servicio no confirmó la reacción.");
  }
}

function prepararEnvio(accountId: string, recipient: string) {
  if (!lineasWhatsappRust()[accountId]) return null;
  const messageId = randomBytes(10).toString("hex").toUpperCase();
  const jid = recipient.endsWith("@c.us") ? recipient.replace(/@c\.us$/, "@s.whatsapp.net")
    : recipient.includes("@") ? recipient : `${recipient}@s.whatsapp.net`;
  return { messageId, jid };
}

function confirmarEnvio(accountId: string, envio: ReturnType<typeof prepararEnvio>, messageId: string) {
  if (!envio) return messageId;
  if (envio.messageId !== messageId) throw new WhatsappRustError("El servicio devolvió un identificador de envío inesperado.");
  return idMensajeRust({ accountId, jid: envio.jid, id: messageId, fromMe: true });
}

export async function sendWhatsappRustMedia(input: {
  accountId: string; recipient: string; kind: string; mimeType: string;
  fileName?: string; caption?: string; dataBase64: string;
}): Promise<string> {
  const envio = prepararEnvio(input.accountId, input.recipient);
  const result = await callWhatsappRust<unknown>("/send-media", "POST", { ...input, ...(envio ? { messageId: envio.messageId } : {}) }, input.accountId);
  const parsed = z.object({ messageId: z.string().min(1) }).safeParse(result);
  if (!parsed.success) throw new WhatsappRustError("El servicio no confirmó el envío del archivo.");
  return confirmarEnvio(input.accountId, envio, parsed.data.messageId);
}

export async function publishWhatsappRustStatus(input: {
  accountId: string;
  kind: "text" | "image" | "video";
  candidateRecipients: string[];
  text?: string;
  backgroundArgb?: number;
  mimeType?: string;
  caption?: string;
  dataBase64?: string;
  thumbnailBase64?: string;
  durationSeconds?: number;
}): Promise<{ messageId: string; recipientsCount: number }> {
  const result = await callWhatsappRust<unknown>("/send-status", "POST", input, input.accountId);
  const parsed = z.object({
    messageId: z.string().min(1),
    recipientsCount: z.number().int().positive().max(10_000),
  }).safeParse(result);
  if (!parsed.success) throw new WhatsappRustError("WhatsApp no confirmó la publicación del estado.");
  return parsed.data;
}

const snapshotSchema = z.object({
  state: z.enum(["disconnected", "starting", "qr", "ready", "auth_failure"]),
  qr: z.string().nullable(),
  phone: z.string().nullable(),
  error: z.string().nullable(),
}).strict();

export async function getWhatsappRustSnapshot(accountId?: string): Promise<WhatsappRustSnapshot> {
  const result = await callWhatsappRust<unknown>("/status", "GET", undefined, accountId);
  const parsed = snapshotSchema.safeParse(result);
  if (!parsed.success) {
    throw new WhatsappRustError("El servicio devolvió un estado de conexión inválido.");
  }
  return parsed.data;
}

export async function sendWhatsappRustStructured(input: {
  accountId: string; recipient: string;
  structured: { kind: "location"; latitude: number; longitude: number; name?: string; address?: string }
    | { kind: "contact"; name: string; phone: string };
}): Promise<string> {
  const envio = prepararEnvio(input.accountId, input.recipient);
  if (!envio) throw new WhatsappRustError("Esta línea no admite mensajes estructurados.");
  const result = await callWhatsappRust<unknown>("/send", "POST", { ...input, text: "", messageId: envio.messageId }, input.accountId);
  const parsed = z.object({ messageId: z.string().min(1) }).safeParse(result);
  if (!parsed.success) throw new WhatsappRustError("El servicio no confirmó el envío.");
  return confirmarEnvio(input.accountId, envio, parsed.data.messageId);
}

export async function sendWhatsappRustText(input: {
  accountId: string;
  recipient: string;
  text: string;
  quote?: { id: string; fromMe: boolean; participant: string | null; text: string | null };
}): Promise<string> {
  const envio = prepararEnvio(input.accountId, input.recipient);
  const result = await callWhatsappRust<unknown>("/send", "POST", { ...input, ...(envio ? { messageId: envio.messageId } : {}) }, input.accountId);
  const parsed = z.object({ messageId: z.string().min(1) }).safeParse(result);
  if (!parsed.success) {
    throw new WhatsappRustError("El servicio no confirmó el envío del mensaje.");
  }
  return confirmarEnvio(input.accountId, envio, parsed.data.messageId);
}
