export function formatContactNumber(value: number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return `Cliente #${String(value).padStart(6, "0")}`;
}
