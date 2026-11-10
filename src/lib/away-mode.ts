export const AWAY_MESSAGE = "En este momento no estamos disponibles. Revisa nuestro horario de atención; una vez estemos conectados te responderemos.";
export const AWAY_MAX_AGE_MS = 15 * 60_000;
export type AwaySettings = { enabled: boolean; activationId: string | null; activatedAt: Date | null; resumedAt: Date | null };
export const DEFAULT_AWAY_SETTINGS: AwaySettings = { enabled: false, activationId: null, activatedAt: null, resumedAt: null };

export function commercialBlockedByAway(settings: AwaySettings, inboundAt: Date | null, explicitlyResumedAt?: Date | null): boolean {
  return settings.enabled || Boolean(settings.resumedAt && (!inboundAt || inboundAt <= settings.resumedAt)
    && (!explicitlyResumedAt || explicitlyResumedAt <= settings.resumedAt));
}

/** El aviso solo puede saltar la pausa con la activación interna que sigue vigente. */
export function awayAllowsReply(settings: AwaySettings, inboundAt: Date | null, activationId?: string, explicitlyResumedAt?: Date | null): boolean {
  if (activationId) return settings.enabled && settings.activationId === activationId;
  return !commercialBlockedByAway(settings, inboundAt, explicitlyResumedAt);
}

export type AwayContext = {
  channel: string; isGroup: boolean; isTest: boolean; isReseller: boolean;
  personal: boolean; aiPaused: boolean; lineId: string | null;
  inboundId: string; direction: string; timestamp: Date;
};

export function canSendAway(settings: AwaySettings, context: AwayContext | null, now = new Date()): boolean {
  if (!settings.enabled || !settings.activationId || !settings.activatedAt || !context ||
    context.channel !== "whatsapp" || context.isGroup || context.isTest || context.isReseller ||
    context.personal || context.aiPaused || context.direction !== "in" || context.timestamp < settings.activatedAt) return false;
  const age = now.getTime() - context.timestamp.getTime();
  return Number.isFinite(age) && age >= -60_000 && age <= AWAY_MAX_AGE_MS;
}
