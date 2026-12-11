const BOGOTA_TIME_ZONE = "America/Bogota";
const DATE_ONLY = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;

function dateParts(date: Date, timeZone = BOGOTA_TIME_ZONE) {
  const values = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(values.map(({ type, value }) => [type, value]));
}

/** La API de Streaming Box fija los vencimientos al día calendario de Bogotá. */
export function bogotaDateOnly(at: Date): string {
  const parts = dateParts(at);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function parseDateOnly(dateOnly: string): Date {
  const match = DATE_ONLY.exec(dateOnly);
  if (!match) throw new Error("Fecha calendario inválida");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error("Fecha calendario inválida");
  }
  return date;
}

export function addDaysToDateOnly(dateOnly: string, days: number): string {
  if (!Number.isInteger(days)) throw new Error("Fecha o cantidad de días inválida");
  const date = parseDateOnly(dateOnly);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function saleReminderDates(soldAt: Date, durationDays: number) {
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3660) {
    throw new Error("La duración de la venta no es válida");
  }
  const soldOn = bogotaDateOnly(soldAt);
  const expiresOn = addDaysToDateOnly(soldOn, durationDays);
  const remindOn = durationDays <= 3
    ? expiresOn
    : addDaysToDateOnly(expiresOn, -3);
  return { soldOn, expiresOn, remindOn };
}

export function saleReminderDatesForExpiry(soldAt: Date, durationDays: number, expiresOn: string) {
  const { soldOn } = saleReminderDates(soldAt, durationDays);
  addDaysToDateOnly(expiresOn, 0);
  return {
    soldOn,
    expiresOn,
    remindOn: durationDays <= 3 ? expiresOn : addDaysToDateOnly(expiresOn, -3),
  };
}

export function bogotaReminderHour(at: Date): number {
  return Number(dateParts(at).hour);
}

export function isReminderSendTime(at: Date, remindOn: string, expiresOn: string): boolean {
  const today = bogotaDateOnly(at);
  const hour = bogotaReminderHour(at);
  return today >= remindOn && today <= expiresOn && hour >= 10 && hour < 18;
}

export function formatBogotaDate(dateOnly: string): string {
  const date = parseDateOnly(dateOnly);
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: BOGOTA_TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}
