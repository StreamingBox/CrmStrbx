/** Plataformas que no deben generar recordatorios automáticos de vencimiento. */
export const SALE_REMINDER_EXCLUDED_SUBSCRIPTION_IDS = [
  8420,
  8491,
  8439,
  8486,
  8376,
  8386,
  8427,
] as const;

const excludedSubscriptionIds = new Set<number>(SALE_REMINDER_EXCLUDED_SUBSCRIPTION_IDS);

export function saleReminderExclusionReason(
  platformName: string,
  subscriptionId?: number
): string | null {
  if (subscriptionId != null && excludedSubscriptionIds.has(subscriptionId)) {
    return `Recordatorio excluido para la suscripción ${subscriptionId}`;
  }

  const normalized = platformName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en-US")
    .replace(/[^a-z0-9]/g, "");

  const excludedPlatform =
    (normalized.includes("youtube") &&
      (normalized.includes("premium") || normalized.includes("music"))) ||
    (normalized.includes("chatgpt") &&
      normalized.includes("cuentapersonal") &&
      normalized.includes("singarantia")) ||
    normalized.includes("capcutpro1dispositivo") ||
    normalized.includes("paramount");

  return excludedPlatform ? "Recordatorio desactivado para esta plataforma" : null;
}

export function isSaleReminderExcluded(platformName: string, subscriptionId?: number): boolean {
  return saleReminderExclusionReason(platformName, subscriptionId) !== null;
}
