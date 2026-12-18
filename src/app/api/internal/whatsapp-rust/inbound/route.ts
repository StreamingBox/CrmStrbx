import { timingSafeEqual } from "node:crypto";
import { apiError, parseBody } from "@/lib/api";
import { getEnv } from "@/lib/env";
import { normalizeMx } from "@/lib/meta/client";
import { ingestInboundMessage } from "@/server/inbox/ingest";
import { resolveInstanceOrg } from "@/server/bot/auth";
import { getOrCreateWhatsappRustPilotAccount } from "@/server/whatsapp-web/accounts";
import { whatsappRustInboundSchema } from "@/server/whatsapp-rust/inbound";
import type { MediaInput } from "@/server/inbox/ingest";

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
  if (env.WHATSAPP_RUST_ENABLED !== "on") {
    return apiError(404, "not_found", "No encontrado");
  }
  if (!autorizado(req, env.WHATSAPP_RUST_CRM_TOKEN)) {
    return apiError(401, "unauthorized", "No autorizado");
  }
  const body = await parseBody(req, whatsappRustInboundSchema);
  if (!body.ok) return body.response;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(503, "organization_unavailable", "El CRM no está listo.");

  try {
    const account = await getOrCreateWhatsappRustPilotAccount(organizationId);

    const esTelefono = body.data.remoteJid.endsWith("@s.whatsapp.net");
    const digits = esTelefono
      ? body.data.remoteJid.slice(0, -"@s.whatsapp.net".length)
      : body.data.phone ?? null;
    const phone = digits ? normalizeMx(digits) : null;
    await ingestInboundMessage({
      organizationId,
      whatsappWebAccountId: account.id,
      identity: {
        identity: esTelefono && phone ? phone : body.data.remoteJid,
        phone,
        waUserId: null,
        profileName: body.data.senderName.trim() || null,
        isGroup: false,
      },
      waMessageId: body.data.waMessageId,
      type: body.data.media?.kind ?? "text",
      text: body.data.text,
      media: body.data.media
        ? {
            kind: body.data.media.kind,
            waMediaId: null,
            mimeType: body.data.media.mimeType,
            fileName: body.data.media.fileName,
            caption: body.data.media.caption,
            payload: null,
            fetchStatus: body.data.media.dataBase64 ? "available" : "failed",
            fetchError: body.data.media.fetchError,
            ...(body.data.media.dataBase64
              ? { data: Buffer.from(body.data.media.dataBase64, "base64") }
              : {}),
          } satisfies MediaInput
        : null,
      requireAvailableMedia: Boolean(body.data.media),
      senderName: body.data.senderName.trim() || null,
      timestamp: String(body.data.timestamp),
    });
    return Response.json({ ok: true });
  } catch {
    // El hook durable reintentará; no incluimos el contenido del chat en logs.
    console.error("[whatsapp-rust] no se pudo guardar un mensaje entrante");
    return apiError(503, "inbound_unavailable", "El CRM no pudo guardar el mensaje.");
  }
}
