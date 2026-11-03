/** Interruptor operativo por línea: no intenta eludir restricciones de WhatsApp. */
export const WHATSAPP_SUSPENSION_MESSAGE =
  "Conexión del CRM suspendida temporalmente tras restricciones de WhatsApp. Atiende desde la app oficial del teléfono y confirma que terminó la restricción antes de volver a vincular.";
export const WHATSAPP_MANUAL_ONLY_MESSAGE =
  "Esta línea está en atención manual: el bot, los saludos y los recordatorios automáticos están desactivados. Puedes responder desde el CRM a chats individuales iniciados por el cliente.";

export function suspendedWhatsappWebAccounts(raw = process.env.WHATSAPP_WEB_SUSPENDED_ACCOUNTS): string[] {
  return [...new Set((raw ?? "").split(",").map((id) => id.trim()).filter(Boolean))];
}

function matchesAccount(values: string[], accountId: string | null | undefined, phone?: string | null): boolean {
  const digits = phone?.replace(/\D/g, "");
  return (!!accountId && values.includes(accountId)) || (!!digits && values.some((id) => /^\+?\d{8,15}$/.test(id) && id.replace(/^\+/, "") === digits));
}

export function manualOnlyWhatsappWebAccounts(): string[] {
  return suspendedWhatsappWebAccounts(process.env.WHATSAPP_WEB_MANUAL_ONLY_ACCOUNTS ?? "");
}

export function isWhatsappWebManualOnly(accountId: string | null | undefined, phone?: string | null): boolean {
  return matchesAccount(manualOnlyWhatsappWebAccounts(), accountId, phone);
}

export function isWhatsappWebAccountSuspended(accountId: string | null | undefined, phone?: string | null): boolean {
  if (!matchesAccount(suspendedWhatsappWebAccounts(), accountId, phone)) return false;
  const raw = process.env.WHATSAPP_WEB_SUSPENDED_UNTIL;
  if (!raw || !/(?:Z|[+-]\d{2}:\d{2})$/.test(raw)) return true;
  const until = Date.parse(raw);
  return !Number.isFinite(until) || Date.now() < until;
}

export function isWhatsappWebAutomationPaused(accountId: string | null | undefined, phone?: string | null): boolean {
  return isWhatsappWebManualOnly(accountId, phone) || isWhatsappWebAccountSuspended(accountId, phone);
}

export function whatsappAutomationPauseMessage(accountId: string | null | undefined): string {
  return isWhatsappWebManualOnly(accountId) ? WHATSAPP_MANUAL_ONLY_MESSAGE : whatsappSuspensionMessage();
}

export function whatsappSuspensionMessage(): string {
  const until = Date.parse(process.env.WHATSAPP_WEB_SUSPENDED_UNTIL ?? "");
  if (!Number.isFinite(until)) return WHATSAPP_SUSPENSION_MESSAGE;
  const date = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" }).format(until);
  return `${WHATSAPP_SUSPENSION_MESSAGE} Pausa del CRM hasta ${date} (hora de Colombia); después podrás conectarla manualmente si el teléfono lo permite.`;
}

/** El modo manual no autoriza iniciar chats ni enviar a grupos. */
export function canSendOnManualWhatsappLine(input: { automated: boolean; isGroup: boolean; lastInboundAt: Date | null }): boolean {
  return !input.automated && !input.isGroup && input.lastInboundAt !== null;
}

/** Estados que requieren revisión del operador, nunca un bucle de reconexión. */
export function requiresWhatsappSessionReview(reason: unknown): boolean {
  return /\b(?:LOGOUT|UNPAIRED(?:_IDLE)?|AUTH_FAILURE|TOS_BLOCK|SMB_TOS_BLOCK|PROXYBLOCK|DEPRECATED_VERSION|MISMATCH|CONFLICT)\b|\bMax qrcode retries reached\b/i.test(String(reason));
}
