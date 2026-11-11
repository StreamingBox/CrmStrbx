import type { schema } from "@/lib/db";
import { renderKb } from "@/server/ai/prompts";
import {
  herramientasEfectivas,
  REGLA_ENLACE_MARKETPLACE,
  REGLA_SALUDO_PREVIO_A_COTIZAR,
  rolDe,
} from "@/lib/agent-roles";
import { normalizeQuickReplyShortcut } from "@/lib/quick-replies";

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
 * 037 — `quickReplies`: respuestas guardadas permitidas por el flujo comercial;
 * se entregan como datos para ramas deterministas, nunca dentro del prompt.
 */
export type BotLlm = { path: string; model: string } | null;
export type BotQuickReply = { shortcut: string; body: string };
export type BotPlatformPrice = { key: string; name: string; aliases: string[]; priceCop: number; durationDays: number; enabled: boolean; stockAvailable: boolean };
export type BotLearningRule = {
  triggerPhrases: string[];
  action: "handoff" | "quick_reply";
  quickReplyShortcut: string | null;
};

function respuestasDelFlujoComercial(
  items: BotQuickReply[],
  learnedShortcuts: Set<string> = new Set(),
): BotQuickReply[] {
  return items.filter(({ shortcut }) => {
    const normalized = normalizeQuickReplyShortcut(shortcut);
    return learnedShortcuts.has(normalized)
      || normalized === "confianza" || normalized === "disponibilidad"
      || /netflix|disney|prime|amazon|spotify|hbo|max|paramount|crunchyroll|youtube|apple|iptv|canva|capcut|chatgpt|notion|directv|gemini|proceso|pago|nequi|combos?/.test(normalized);
  });
}

export function serializeBotProfile(
  profile: AgentProfile,
  kb: KbEntry[],
  llm: BotLlm = null,
  quickReplies: BotQuickReply[] = [],
  learningRules: BotLearningRule[] = [],
  platformPrices: BotPlatformPrice[] = [],
) {
  const role = rolDe(profile.role);
  const learnedShortcuts = new Set(
    learningRules
      .filter((rule) => rule.action === "quick_reply" && rule.quickReplyShortcut)
      .map((rule) => normalizeQuickReplyShortcut(rule.quickReplyShortcut ?? "")),
  );
  for (const platform of platformPrices) learnedShortcuts.add(platform.key);
  const savedInstructions = profile.instructions?.trim() ?? "";
  // El perfil puede llevar meses guardado en la BD. Incluir estas reglas al
  // serializar aplica los cambios comerciales sin exigir recargar el preset.
  const runtimeRules = role.clave === "asistente_comercial"
    ? [
        !savedInstructions.includes("FACEBOOK MARKETPLACE:")
          ? REGLA_ENLACE_MARKETPLACE
          : null,
        !savedInstructions.includes("SALUDO PREVIO A COTIZAR:")
          ? REGLA_SALUDO_PREVIO_A_COTIZAR
          : null,
      ].filter((rule): rule is string => rule !== null)
    : [];
  const instructions = runtimeRules.length
    ? [savedInstructions, ...runtimeRules].filter(Boolean).join("\n")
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
    // Solo el agente comercial usa estos textos en ramas explícitas; no se
    // agregan al prompt ni se consumen como tokens del modelo.
    quickReplies:
      role.clave === "asistente_comercial"
        ? respuestasDelFlujoComercial(quickReplies, learnedShortcuts)
        : [],
    // Reglas aprendidas se aplican en la guarda determinista, no se agregan
    // al prompt de IA ni consumen tokens en conversaciones.
    learningRules:
      role.clave === "asistente_comercial" ? learningRules.slice(0, 100) : [],
    platformPrices: role.clave === "asistente_comercial" ? platformPrices : [],
    llm,
  };
}
