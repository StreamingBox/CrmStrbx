import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { apiError } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { serializeBotProfile, type BotLlm } from "@/server/bot/profile";
import { resolveAiProvider } from "@/lib/ai/provider";
import { approvedConversationLearningRules } from "@/server/conversation-learning/service";
import { listPlatformPrices, resolveQuickReplyPrices } from "@/server/platform-prices/service";
import { getStreamingBoxCodeAutomation } from "@/server/streaming-box-codes/automation";
import type { ClaveHerramienta } from "@/lib/agent-roles";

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
  const serialized = serializeBotProfile(profile, kb, llm,
    await resolveQuickReplyPrices(organizationId, quickReplies, platforms), learningRules, platformPrices);
  const codeAutomation = await getStreamingBoxCodeAutomation(organizationId);
  if (profile.role === "asistente_comercial" && codeAutomation.enabled) {
    const tools = new Set<ClaveHerramienta>(serialized.profile.tools);
    tools.add("codigos");
    serialized.profile.tools = [...tools];
    serialized.profile.instructions = [
      serialized.profile.instructions,
      "CÓDIGO NETFLIX: solo después de que este chat haya recibido la guía completa de Netflix enviada por el CRM, solicita el código inmediatamente si el último mensaje del cliente es «CÓDIGO» o una confirmación breve de esa guía (por ejemplo: «sí», «ok», «dale», «listo», «ya», «hecho», «perfecto», «de una» o «ya lo solicité»). No llames la herramienta por respuestas positivas a otros temas, mensajes ambiguos ni una frase que solo mencione códigos. No escribas otro mensaje: el CRM consulta Streaming Box y entrega el resultado por esta conversación; el código no se muestra a la IA. La consulta solo funciona con una suscripción Netflix vigente única y la guía vigente de este chat. Si la herramienta no está disponible o falla, guarda silencio y pasa el chat a atención humana. No solicites códigos de otras plataformas con esta acción.",
    ].filter(Boolean).join("\n");
  }
  return Response.json(serialized, { headers: { "cache-control": "no-store" } });
}
