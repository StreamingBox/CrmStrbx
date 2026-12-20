import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { apiError } from "@/lib/api";
import { getEnv } from "@/lib/env";
import { resolveInstanceOrg } from "@/server/bot/auth";
import { lineasWhatsappRust } from "@/server/whatsapp-rust/client";
import { estadoHistorialMigracion, sincronizarHistorialMigracion, startWhatsappWeb } from "@/server/whatsapp-web/client";
import { getWhatsappWebAccount } from "@/server/whatsapp-web/accounts";

export const dynamic = "force-dynamic";
const consulta = z.object({ accountId: z.string().regex(/^waweb_[a-z0-9]+$/) });

async function ejecutar(req: Request, iniciar: boolean) {
  const env = getEnv();
  if (env.WHATSAPP_RUST_PREPARE !== "on") return apiError(404, "not_found", "No encontrado");
  const expected = env.WHATSAPP_RUST_LINES_CRM_TOKEN;
  const actual = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!expected || expected.length < 32 || !actual || Buffer.byteLength(actual) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))) return apiError(401, "unauthorized", "No autorizado");
  const parsed = consulta.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return apiError(400, "invalid_account", "Cuenta inválida");
  const org = await resolveInstanceOrg();
  if (!org) return apiError(503, "organization_unavailable", "CRM no disponible");
  const cuenta = await getWhatsappWebAccount(org, parsed.data.accountId);
  const config = lineasWhatsappRust()[parsed.data.accountId];
  if (!cuenta || !config || cuenta.phone?.replace(/\D/g, "") !== config.phone || !["web", "rust"].includes(cuenta.connector))
    return apiError(403, "line_not_enabled", "Cuenta no autorizada para migración");
  const sync = iniciar ? sincronizarHistorialMigracion(org, cuenta.id) : estadoHistorialMigracion(org, cuenta.id);
  if (!sync) {
    if (iniciar) void startWhatsappWeb(org, cuenta.id, { soloHistorial: true })
      .catch(() => console.warn("[whatsapp-web] no se pudo iniciar la lectura histórica", { accountId: cuenta.id }));
    return apiError(409, "session_unavailable", "La sesión histórica se está preparando");
  }
  return Response.json({ sync }, { status: iniciar ? 202 : 200 });
}
export async function GET(req: Request) { return ejecutar(req, false); }
export async function POST(req: Request) { return ejecutar(req, true); }

