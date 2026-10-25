import type { schema } from "@/lib/db";
import { renderKb } from "@/server/ai/prompts";
import { herramientasEfectivas, REGLA_ENLACE_MARKETPLACE, rolDe } from "@/lib/agent-roles";

type AgentProfile = typeof schema.agentProfile.$inferSelect;
type KbEntry = typeof schema.kbEntry.$inferSelect;

/**
 * Payload del perfil del agente para un cerebro externo.
 *
 * `enabled` NO viaja: ese flag gobierna la IA in-process de Vocero; el bot
 * externo se pausa por conversación (`aiEnabled` del contexto y los handoffs),
 * no por este endpoint. `resources` nace vacío para que el shape del consumidor
 * no cambie cuando existan recursos alternativos reales.
 *
 * 034 — `role` y `tools`: qué hace el agente y con qué herramientas (las
 * claves de `src/lib/agent-roles.ts`; `escalar` siempre). Aditivas: un cerebro
 * que no las conozca las ignora y enciende todo, como antes.
 *
 * 036 — `llm`: con qué piensa el cerebro sin llave propia. `path` es el proxy
 * (`/api/bot/llm`, que le pone la llave de Ajustes → IA) y `model`, el que
 * eligió el negocio. `null` sin proveedor de IA configurado o con la llave
 * pausada: el cerebro no tiene con qué pensar por el CRM.
 */
export type BotLlm = { path: string; model: string } | null;

export function serializeBotProfile(profile: AgentProfile, kb: KbEntry[], llm: BotLlm = null) {
  const role = rolDe(profile.role);
  const savedInstructions = profile.instructions?.trim() ?? "";
  // El perfil puede llevar meses guardado en la BD. Incluir esta regla al
  // serializar evita exigir que el dueño vuelva a cargar el preset comercial.
  const instructions =
    role.clave === "asistente_comercial" &&
    !savedInstructions.includes("FACEBOOK MARKETPLACE:")
      ? [savedInstructions, REGLA_ENLACE_MARKETPLACE].filter(Boolean).join("\n")
      : profile.instructions ?? null;

  return {
    profile: {
      name: profile.name,
      tone: profile.tone ?? null,
      instructions,
      escalationRules: profile.escalationRules ?? null,
      greeting: profile.greeting ?? null,
      role: role.clave,
      tools: herramientasEfectivas(profile.tools),
    },
    kb: renderKb(kb),
    resources: [] as { label: string; url: string }[],
    llm,
  };
}
