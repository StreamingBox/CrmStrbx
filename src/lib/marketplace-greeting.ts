export const MARKETPLACE_GREETING_MAX_AGE_MS = 15 * 60_000;

/** Reconoce una consulta genérica, sin abrir el enlace ni inferir el producto. */
export function isMarketplaceOpening(text: string | null | undefined): boolean {
  if (!text) return false;
  let marketplace = false;
  const rest = text.replace(/https?:\/\/[^\s<>]+/gi, (raw) => {
    try {
      const url = new URL(raw.replace(/[),.!?]+$/, ""));
      if (/^(www\.|m\.)?facebook\.com$/i.test(url.hostname) && /^\/marketplace\/item\/\d+\/?$/i.test(url.pathname)) {
        marketplace = true;
        return " ";
      }
    } catch { /* queda como texto no reconocido */ }
    return raw;
  });
  if (!marketplace) return false;
  const normalized = rest.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  return /^(?:(?:hola|buenas|buenos dias|buenas tardes|buenas noches|saludos)\s*)?(?:(?:aun |todavia )?(?:sigue (?:estando )?|esta |se encuentra )?disponible(?: (?:este|ese|el) (?:articulo|producto))?|me interesa|quiero informacion)?$/.test(normalized);
}

export type GreetingContext = {
  channel: string; isGroup: boolean; isTest: boolean; aiEnabled: boolean;
  aiPaused: boolean; handoffAt: Date | null; lineId: string | null;
  firstMessage: { id: string; direction: string; type: string; text: string | null; timestamp: Date } | null;
  hasOutbound: boolean;
  latestInboundText?: string | null;
};

export function canSendMarketplaceGreeting(context: GreetingContext | null, messageId: string, now = new Date()): boolean {
  if (!context || context.channel !== "whatsapp" || context.isGroup || context.isTest ||
    !context.aiEnabled || context.aiPaused || context.handoffAt || !context.lineId || context.hasOutbound) return false;
  const first = context.firstMessage;
  if (!first || first.id !== messageId || first.direction !== "in" || first.type !== "text" || !isMarketplaceOpening(first.text)) return false;
  const age = now.getTime() - first.timestamp.getTime();
  return Number.isFinite(age) && age >= -60_000 && age <= MARKETPLACE_GREETING_MAX_AGE_MS;
}
