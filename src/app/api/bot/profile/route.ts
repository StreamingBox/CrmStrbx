import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { apiError } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { serializeBotProfile, type BotLlm } from "@/server/bot/profile";
import { resolveAiProvider } from "@/lib/ai/provider";
import { approvedConversationLearningRules } from "@/server/conversation-learning/service";
import { listPlatformPrices, resolveQuickReplyPrices } from "@/server/platform-prices/service";

export const dynamic = "force-dynamic";

/**
 * Perfil del agente + knowledge base para un cerebro externo.
 * GET /api/bot/profile → perfil, conocimiento, recursos y (para el rol
 * comercial) respuestas rápidas de Netflix, proceso y pago. Sin caché: cada
 * consulta refleja lo que el dueño dejó en la UI al momento.
 */
export async function GET(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;

  const organizationId = await resolveInstanceOrg();
  if (!organizationId) {
    return apiError(409, "no_org", "La instancia aún no tiene organización");
  }

  const db = getDb();
  const profiles = await db
    .select()
    .from(schema.agentProfile)
    .where(eq(schema.agentProfile.organizationId, organizationId))
    .limit(1);
  const profile = profiles[0];
  if (!profile) {
    // Condición esperada (instancia sin perfil): el bot cae a su brief local.
    return apiError(404, "no_profile", "La instancia no tiene perfil de agente");
  }

  const kb = await db
    .select()
    .from(schema.kbEntry)
    .where(eq(schema.kbEntry.organizationId, organizationId))
    .orderBy(asc(schema.kbEntry.createdAt));

  const quickReplies = await db
    .select({
      shortcut: schema.quickReply.shortcut,
      body: schema.quickReply.body,
    })
    .from(schema.quickReply)
    .where(eq(schema.quickReply.organizationId, organizationId))
    .orderBy(asc(schema.quickReply.shortcut));

  // 036 — Con qué piensa el cerebro que no trae llave: el proxy del CRM.
  const ia = await resolveAiProvider(organizationId);
  const llm: BotLlm = ia.ok && ia.provider.model ? { path: "/api/bot/llm", model: ia.provider.model } : null;
  const learningRules = await approvedConversationLearningRules(organizationId);

  const platforms = await listPlatformPrices(organizationId);
  const platformPrices = platforms.map((platform) => ({
    key: platform.shortcut, name: platform.name, aliases: platform.aliases,
    priceCop: platform.priceCop, durationDays: platform.durationDays, enabled: platform.enabled,
    stockAvailable: platform.stockAvailable,
  }));
  return Response.json(serializeBotProfile(profile, kb, llm,
    await resolveQuickReplyPrices(organizationId, quickReplies, platforms), learningRules, platformPrices), { headers: { "cache-control": "no-store" } });
}
