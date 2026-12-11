import { formatBogotaDate } from "@/server/sales-reminders/dates";

export type SaleReminderMessageItem = {
  platformName: string;
  expiresOn: string;
};

/** Un solo recordatorio lista todas las suscripciones que vencen en el grupo. */
export function saleReminderMessage(items: readonly SaleReminderMessageItem[]): string {
  if (items.length === 0) throw new Error("El recordatorio debe incluir al menos una cuenta");

  const lines = items.map(({ platformName, expiresOn }) =>
    `• *${platformName.replaceAll("*", "")}* vence el *${formatBogotaDate(expiresOn)}*.`
  );
  const intro = items.length === 1
    ? "Te recordamos que esta cuenta está próxima a vencer:"
    : "Te recordamos que estas cuentas están próximas a vencer:";

  return `¡Hola! 😊 ${intro}\n\n${lines.join("\n")}\n\n¿Quieres renovar alguna? Respóndenos por aquí y con gusto te ayudamos. 🎁`;
}
