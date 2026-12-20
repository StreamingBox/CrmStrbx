import { MODEL_HANDOFF_DETAILS, type ModelHandoffDetail } from "@/lib/automation-status";

/**
 * Motivos por los que un cerebro externo devuelve la conversación a un humano.
 *
 * El catálogo es cerrado, pero se aplica con FALLBACK, nunca rechazando: un
 * motivo fuera de lista no puede costar el handoff. Un 422 aquí dejaría al bot
 * hablándole a alguien que acaba de pedir una persona — el peor final posible
 * de esa ruta. Del otro lado hay un LLM: tarde o temprano manda "porque se
 * enojó" en vez de "hostilidad".
 */

export const HANDOFF_REASONS = [
  "cliente",
  "soporte",
  "modelo",
  "error",
  "ventana",
  "hostilidad",
] as const;

export type HandoffReason = (typeof HANDOFF_REASONS)[number];

export type { ModelHandoffDetail };

export function modelHandoffDetail(raw: string | undefined | null): ModelHandoffDetail | null {
  const value = raw?.trim().toLowerCase() ?? "";
  const match = /^modelo:([a-z_]+)$/.exec(value);
  if (match?.[1] && (MODEL_HANDOFF_DETAILS as readonly string[]).includes(match[1])) {
    return match[1] as ModelHandoffDetail;
  }
  return null;
}

export function toHandoffReason(raw: string | undefined | null): HandoffReason {
  const v = raw?.trim().toLowerCase().split(":", 1)[0] ?? "";
  return (HANDOFF_REASONS as readonly string[]).includes(v)
    ? (v as HandoffReason)
    : "modelo";
}
