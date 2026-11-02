/** Interruptor operativo por línea: no intenta eludir restricciones de WhatsApp. */
export const WHATSAPP_SUSPENSION_MESSAGE =
  "Conexión del CRM suspendida para proteger esta línea tras restricciones de WhatsApp. Atiende desde la app oficial del teléfono y revisa la conexión oficial de Meta antes de reactivarla.";

export function suspendedWhatsappWebAccounts(raw = process.env.WHATSAPP_WEB_SUSPENDED_ACCOUNTS): string[] {
  return [...new Set((raw ?? "").split(",").map((id) => id.trim()).filter(Boolean))];
}

export function isWhatsappWebAccountSuspended(accountId: string | null | undefined, phone?: string | null): boolean {
  const suspended = suspendedWhatsappWebAccounts();
  const digits = phone?.replace(/\D/g, "");
  return (!!accountId && suspended.includes(accountId)) || (!!digits && suspended.some((id) => /^\+?\d{8,15}$/.test(id) && id.replace(/^\+/, "") === digits));
}

/** Estados que requieren revisión del operador, nunca un bucle de reconexión. */
export function requiresWhatsappSessionReview(reason: unknown): boolean {
  return /\b(?:LOGOUT|UNPAIRED(?:_IDLE)?|AUTH_FAILURE|TOS_BLOCK|SMB_TOS_BLOCK|PROXYBLOCK|DEPRECATED_VERSION|MISMATCH|CONFLICT)\b/i.test(String(reason));
}
