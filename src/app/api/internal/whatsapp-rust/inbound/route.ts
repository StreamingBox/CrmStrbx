import { timingSafeEqual } from "node:crypto";
import { apiError, parseBody } from "@/lib/api";
import { getEnv } from "@/lib/env";
import { normalizeMx } from "@/lib/meta/client";
import { ingestInboundMessage, ingestManualOutboundMessage, type MediaInput } from "@/server/inbox/ingest";
import { resolveInstanceOrg } from "@/server/bot/auth";
import { getOrCreateWhatsappRustPilotAccount, getWhatsappWebAccount } from "@/server/whatsapp-web/accounts";
import { whatsappRustInboundSchema } from "@/server/whatsapp-rust/inbound";
import { lineaWhatsappRustConfigurada } from "@/server/whatsapp-rust/client";
import { resolverIdWhatsappRust } from "@/server/whatsapp-rust/identidad";

export const dynamic = "force-dynamic";

function autorizado(req: Request, expected: string | undefined): boolean {
  if (!expected || expected.length < 32) return false;
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization")?.trim() ?? "");
  if (!match?.[1]) return false;
  const actual = Buffer.from(match[1]);
  const wanted = Buffer.from(expected);
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

export async function POST(req: Request) {
  const env = getEnv();
  if (env.WHATSAPP_RUST_ENABLED !== "on") return apiError(404, "not_found", "No encontrado");
  const piloto = autorizado(req, env.WHATSAPP_RUST_CRM_TOKEN);
  const migradas = autorizado(req, env.WHATSAPP_RUST_LINES_CRM_TOKEN);
  if (!piloto && !migradas) return apiError(401, "unauthorized", "No autorizado");
  const body = await parseBody(req, whatsappRustInboundSchema);
  if (!body.ok) return body.response;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(503, "organization_unavailable", "El CRM no está listo.");
  let accountId = "desconocida";
  let etapa = "cuenta";
  let grupo = false;
  let conAdjunto = false;
  try {
    const data = body.data;
    accountId = data.accountId;
    grupo = data.remoteJid.endsWith("@g.us");
    conAdjunto = Boolean(data.media);
    if (data.accountId === "waweb_rust_pilot" ? !piloto : !migradas) return apiError(401, "unauthorized", "No autorizado");
    const account = data.accountId === "waweb_rust_pilot"
      ? await getOrCreateWhatsappRustPilotAccount(organizationId)
      : await getWhatsappWebAccount(organizationId, data.accountId);
    if (!account || account.connector !== "rust" ||
      (data.accountId !== "waweb_rust_pilot" && !lineaWhatsappRustConfigurada(account.id, account.phone))) {
      return apiError(403, "line_not_enabled", "La línea no está habilitada.");
    }
    etapa = "identidad";
    const group = grupo;
    const digits = data.remoteJid.endsWith("@s.whatsapp.net")
      ? data.remoteJid.slice(0, -"@s.whatsapp.net".length) : data.phone ?? null;
    const phone = !group && digits ? normalizeMx(digits) : null;
    const identity = {
      identity: group ? data.remoteJid : data.remoteJid.endsWith("@lid") ? data.remoteJid : phone ?? data.remoteJid,
      phone,
      waUserId: null,
      profileName: group ? null : data.senderName.trim() || null,
      isGroup: group,
    };
    const waMessageId = data.accountId === "waweb_rust_pilot" ? data.waMessageId : await resolverIdWhatsappRust({
      organizationId, accountId: account.id, jid: data.remoteJid, id: data.waMessageId,
      fromMe: data.fromMe ?? false, participant: data.participant, timestamp: data.timestamp, phone,
    });
    const media: MediaInput | null = data.media ? {
      kind: data.media.kind, waMediaId: null, mimeType: data.media.mimeType,
      fileName: data.media.fileName, caption: data.media.caption, payload: data.media.payload ?? null,
      fetchStatus: data.media.dataBase64 || data.media.payload != null ? "available" : "failed", fetchError: data.media.fetchError,
      ...(data.media.dataBase64 ? { data: Buffer.from(data.media.dataBase64, "base64") } : {}),
    } : null;
    const replyTo = data.reply ? {
      waMessageId: await resolverIdWhatsappRust({
        organizationId, accountId: account.id, jid: data.remoteJid, id: data.reply.id,
        fromMe: data.reply.fromMe ?? false, participant: data.reply.participant, timestamp: data.timestamp, phone,
      }),
      text: data.reply.text, senderName: null, type: "text",
    } : null;
    const common = { organizationId, whatsappWebAccountId: account.id, identity, waMessageId,
      type: data.media?.kind ?? "text", text: data.text, media, replyTo,
      timestamp: String(data.timestamp), historicalSync: data.historical ?? false };
    etapa = "persistencia";
    if (data.fromMe) await ingestManualOutboundMessage(common);
    else await ingestInboundMessage({ ...common, senderName: data.senderName.trim() || null,
      requireAvailableMedia: Boolean(media) });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("[whatsapp-rust] no se pudo guardar un mensaje", {
      accountId,
      etapa,
      grupo,
      conAdjunto,
      errorType: error instanceof Error ? error.name : "desconocido",
    });
    return apiError(503, "inbound_unavailable", "El CRM no pudo guardar el mensaje.");
  }
}
