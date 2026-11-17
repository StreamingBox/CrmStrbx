/** Plataformas que no deben generar recordatorios automáticos de vencimiento. */
export function isSaleReminderExcluded(platformName: string): boolean {
  const normalized = platformName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en-US")
    .replace(/[^a-z0-9]/g, "");

  return (
    (normalized.includes("youtube") && normalized.includes("premium")) ||
    normalized.includes("paramount")
  );
}
