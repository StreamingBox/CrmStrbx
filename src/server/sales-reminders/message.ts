import { formatBogotaDate } from "@/server/sales-reminders/dates";

/** Única plantilla que usa el worker y que se muestra en el calendario. */
export function saleReminderMessage(platformName: string, expiresOn: string): string {
  return `Hola. Te recordamos que tu cuenta de ${platformName} vence el ${formatBogotaDate(expiresOn)}. Si deseas renovarla, responde por este chat y te ayudamos.`;
}
