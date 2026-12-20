import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { getEnv } from "@/lib/env";
import { resolveInstanceOrg } from "@/server/bot/auth";
import { ensureAssetAvailable } from "@/server/whatsapp/media";
import { lineasWhatsappRust } from "@/server/whatsapp-rust/client";
import { getWhatsappWebAccount } from "@/server/whatsapp-web/accounts";

export const dynamic = "force-dynamic";

const entrada = z.object({
  accountId: z.string().regex(/^waweb_[a-z0-9]+$/),
  assetId: z.string().regex(/^ma_[a-z0-9]+$/),
});

/** Recupera un adjunto histórico de una de las líneas autorizadas. */
export async function POST(req: Request) {
  const env = getEnv();
  const expected = env.WHATSAPP_RUST_LINES_CRM_TOKEN;
  const actual = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (env.WHATSAPP_RUST_PREPARE !== "on") return apiError(404, "not_found", "No encontrado");
  if (!expected || expected.length < 32 || !actual || Buffer.byteLength(actual) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))) return apiError(401, "unauthorized", "No autorizado");
  const parsed = await parseBody(req, entrada);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const org = await resolveInstanceOrg();
  if (!org) return apiError(503, "organization_unavailable", "CRM no disponible");
  const config = lineasWhatsappRust()[body.accountId];
  const cuenta = await getWhatsappWebAccount(org, body.accountId);
  if (!config || !cuenta || cuenta.connector !== "rust" || cuenta.phone?.replace(/\D/g, "") !== config.phone)
    return apiError(403, "line_not_enabled", "Línea no autorizada");
  const [asset] = await getDb().select().from(schema.mediaAsset).where(scoped(
    schema.mediaAsset.organizationId, org, eq(schema.mediaAsset.id, body.assetId)
  )).limit(1);
  const payload = asset?.payload as { whatsappWebAccountId?: unknown; whatsappWebMessageId?: unknown } | null;
  if (!asset || !payload || payload.whatsappWebAccountId !== body.accountId || typeof payload.whatsappWebMessageId !== "string")
    return apiError(404, "not_found", "Adjunto no encontrado");
  if (asset.fetchStatus === "available") return Response.json({ status: "available" });
  const recovered = await ensureAssetAvailable(org, asset.id, true, 1);
  return Response.json({ status: recovered?.fetchStatus ?? "failed" });
}
