/** Convierte una fecha válida a ISO y representa fechas corruptas como null. */
export function isoDateOrNull(value: Date | null | undefined): string | null {
  if (!value) return null;
  const timestamp = value.getTime();
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}
