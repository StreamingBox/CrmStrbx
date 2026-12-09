import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getEnv } from "@/lib/env";
import { normalizeMx } from "@/lib/meta/client";
import { ingestInboundMessage } from "@/server/inbox/ingest";
import { resolveInstanceOrg } from "@/server/bot/auth";
import { getOrCreateWhatsappRustPilotAccount, WHATSAPP_RUST_PILOT_ACCOUNT_ID } from "@/server/whatsapp-web/accounts";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  accountId: z.literal(WHATSAPP_RUST_PILOT_ACCOUNT_ID),
  remoteJid: z.string().regex(/^\d{7,15}@s\.whatsapp\.net$/),
  waMessageId: z.string().min(1).max(256),
  senderName: z.string().max(200),
  timestamp: z.number().int().positive(),
  text: z.string().min(1).max(4096),
}).strict();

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
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(503, "organization_unavailable", "El CRM no está listo.");

  try {
    const account = await getOrCreateWhatsappRustPilotAccount(organizationId);

    const digits = body.data.remoteJid.slice(0, -"@s.whatsapp.net".length);
    const phone = normalizeMx(digits);
    await ingestInboundMessage({
      organizationId,
      whatsappWebAccountId: account.id,
      manualOnly: true,
      identity: {
        identity: phone,
        phone,
        waUserId: null,
        profileName: body.data.senderName.trim() || null,
        isGroup: false,
      },
      waMessageId: body.data.waMessageId,
      type: "text",
      text: body.data.text,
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
