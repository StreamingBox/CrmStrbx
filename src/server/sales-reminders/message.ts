import { formatBogotaDate } from "@/server/sales-reminders/dates";

/** Única plantilla que usa el worker y que se muestra en el calendario. */
export function saleReminderMessage(platformName: string, expiresOn: string): string {
  return `¡Hola! 😊 Te contamos que tu cuenta de ${platformName} vence el ${formatBogotaDate(expiresOn)}. 📅✨\n\n¿Quieres renovarla? Respóndenos por aquí y con gusto te ayudamos. 🍿`;
}
