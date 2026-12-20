/** Reglas puras para el agrupado de ráfagas y la revisión de turnos sin respuesta. */
export const RESPONSE_WATCHDOG_DELAY_MS = 10 * 60_000;
export const RESPONSE_WATCHDOG_RETRIES = 2;

export type IncomingSummary = { type: string; text: string | null };

function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es-CO")
    .trim();
}

/** Extiende un poco la espera para adjuntos y entradas muy cortas o de saludo. */
export function coalesceWindowMs(
  messages: readonly IncomingSummary[],
  baseMs: number,
  extendedMs: number
): number {
  const requiresMoreTime = messages.some((message) => {
    if (message.type !== "text") return true;
    const text = normalize(message.text ?? "");
    if (!text) return true;
    if (/https?:\/\//.test(text) || /marketplace|facebook/i.test(text)) return true;
    const words = text.split(/\s+/u).filter(Boolean);
    return words.length <= 3;
  });
  return requiresMoreTime ? Math.max(baseMs, extendedMs) : baseMs;
}

const CLOSING_ACKS = new Set([
  "gracias",
  "muchas gracias",
  "mil gracias",
  "ok",
  "okay",
  "entendido",
  "listo",
  "vale",
  "👍",
  "🙏",
  "👌",
]);

/** Evita reactivar una respuesta ante un cierre breve, salvo que el agente preguntara. */
export function isClosingAcknowledgement(
  message: IncomingSummary,
  previousAgentAskedQuestion: boolean
): boolean {
  if (previousAgentAskedQuestion) return false;
  if (message.type !== "text") return false;
  const normalized = normalize(message.text ?? "").replace(/^[.!¡¿?,;:]+|[.!¡¿?,;:]+$/gu, "").trim();
  return CLOSING_ACKS.has(normalized);
}

export type WatchdogAction = "responded" | "cancelled" | "retry" | "handoff";

export function hayReintentoEnCurso(
  rootId: string,
  live: readonly { id: string; watchdogRootId: string | null }[]
): boolean {
  return live.some((dispatch) => dispatch.id !== rootId && dispatch.watchdogRootId === rootId);
}

export function watchdogAction(facts: {
  hasCorrelatedResponse: boolean;
  hasHumanControl: boolean;
  hasNewerInbound: boolean;
  hasNewerDispatch: boolean;
  isClosingAcknowledgement: boolean;
  retryCount: number;
}): WatchdogAction {
  if (facts.hasCorrelatedResponse) return "responded";
  if (facts.hasHumanControl || facts.hasNewerInbound || facts.hasNewerDispatch || facts.isClosingAcknowledgement) {
    return "cancelled";
  }
  return facts.retryCount < RESPONSE_WATCHDOG_RETRIES ? "retry" : "handoff";
}
