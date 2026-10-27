/**
 * Catálogo del proveedor de IA (Ajustes → IA). Sin imports de servidor: lo
 * leen también los componentes de cliente.
 *
 * Un preset es solo una ayuda para no escribir la `base_url` a mano. Lo que
 * identifica al proveedor en la base es la `base_url`: cualquier API
 * compatible con la de OpenAI sirve (OpenRouter, OpenAI, Groq, un vLLM
 * propio…), que es la única frontera con el LLM que admite la constitución.
 */

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api";
export const GEMINI_OPENAI_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/openai";
export const GEMINI_DEFAULT_MODEL = "gemini-3.8-flash";
export const META_MODEL_API_BASE_URL = "https://api.meta.ai/v1";
export const MUSE_SPARK_DEFAULT_MODEL = "muse-spark-1.3";
export const CLAUDE_MWAPI_BASE_URL = "https://api.mwapi.dev/v1";
export const CLAUDE_MWAPI_DEFAULT_MODEL = "claude-haiku-4-5-20251001";
export const CLAUDE_MWAPI_MODELS = [
  "claude-haiku-4-5-20251001",
  "claude-opus-4-6",
  "claude-opus-4-7",
  "claude-opus-4-8",
  "claude-opus-5",
  "claude-opus-5-5",
  "claude-sonnet-4-6",
  "claude-sonnet-5",
] as const;

export const AI_PROVIDERS = [
  "openrouter",
  "gemini",
  "meta_muse_spark",
  "claude_mwapi",
  "openai_compatible",
] as const;
export type AiProviderId = (typeof AI_PROVIDERS)[number];

export const AI_STATUSES = [
  "active",
  "paused_invalid_token",
  "paused_no_credit",
] as const;
export type AiStatus = (typeof AI_STATUSES)[number];

export type AiProviderPreset = {
  id: AiProviderId;
  label: string;
  /** Fija en el preset; `null` = la escribe el dueño. */
  baseUrl: string | null;
  modelPlaceholder: string;
  tokenPlaceholder: string;
};

export const AI_PROVIDER_PRESETS: Record<AiProviderId, AiProviderPreset> = {
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: OPENROUTER_BASE_URL,
    modelPlaceholder: "openai/gpt-4o-mini",
    tokenPlaceholder: "sk-or-…",
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    baseUrl: GEMINI_OPENAI_BASE_URL,
    modelPlaceholder: GEMINI_DEFAULT_MODEL,
    tokenPlaceholder: "AIza…",
  },
  meta_muse_spark: {
    id: "meta_muse_spark",
    label: "Meta Muse Spark",
    baseUrl: META_MODEL_API_BASE_URL,
    modelPlaceholder: MUSE_SPARK_DEFAULT_MODEL,
    tokenPlaceholder: "Clave de Meta Model API",
  },
  claude_mwapi: {
    id: "claude_mwapi",
    label: "Claude (MWAPI)",
    baseUrl: CLAUDE_MWAPI_BASE_URL,
    modelPlaceholder: CLAUDE_MWAPI_DEFAULT_MODEL,
    tokenPlaceholder: "API key de MWAPI",
  },
  openai_compatible: {
    id: "openai_compatible",
    label: "Otro compatible con OpenAI",
    baseUrl: null,
    modelPlaceholder: "gpt-4.1-mini",
    tokenPlaceholder: "sk-…",
  },
};

export const AI_STATUS_LABEL: Record<AiStatus, string> = {
  active: "Activo",
  paused_invalid_token: "Pausado: llave rechazada",
  paused_no_credit: "Pausado: sin saldo",
};

/** A qué preset corresponde una base URL (la del entorno o una guardada). */
export function presetDeBaseUrl(baseUrl: string): AiProviderId {
  const root = apiRoot(baseUrl);
  if (root === apiRoot(OPENROUTER_BASE_URL)) return "openrouter";
  if (root === apiRoot(GEMINI_OPENAI_BASE_URL)) return "gemini";
  if (root === apiRoot(META_MODEL_API_BASE_URL)) return "meta_muse_spark";
  if (root === apiRoot(CLAUDE_MWAPI_BASE_URL)) return "claude_mwapi";
  return "openai_compatible";
}

/**
 * La raíz `/v1` de una API OpenAI-compatible.
 *
 * La convención del repo es la base SIN `/v1` (`https://openrouter.ai/api`),
 * pero media internet publica la suya CON él (`https://api.groq.com/openai/v1`).
 * Se aceptan las dos: si ya termina en `/v1` no se duplica. Con la antigua
 * concatenación a ciegas, pegar la segunda daba `/v1/v1/chat/completions` y
 * un 404 que no explicaba nada.
 */
export function apiRoot(baseUrl: string): string {
  const sinBarra = baseUrl.trim().replace(/\/+$/, "");
  return /\/v1$/i.test(sinBarra) || /\/v\d+(?:alpha|beta)\/openai$/i.test(sinBarra)
    ? sinBarra
    : `${sinBarra}/v1`;
}

export function chatCompletionsUrl(baseUrl: string): string {
  return `${apiRoot(baseUrl)}/chat/completions`;
}

export function modelsUrl(baseUrl: string): string {
  return `${apiRoot(baseUrl)}/models`;
}

/** Endpoint Messages de Anthropic-compatible gateways como MWAPI. */
export function anthropicMessagesUrl(baseUrl: string): string {
  return `${apiRoot(baseUrl)}/messages`;
}

/** Los últimos 4 del token: lo único que viaja a la UI. */
export function last4(token: string): string {
  return token.slice(-4);
}
