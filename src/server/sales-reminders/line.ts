type ReminderLine = {
  sourceWhatsappWebAccountId: string | null;
  sourcePhoneNumberId: string | null;
};

type CurrentWhatsappLine = {
  webAccountId: string | null;
  phoneNumberId: string | null;
};

/** No permite mandar el aviso por una línea distinta a la que recibió el chat. */
export function isOriginalWhatsappLineAvailable(
  reminder: ReminderLine,
  transport: "meta" | "web",
  current: CurrentWhatsappLine
): boolean {
  if (reminder.sourceWhatsappWebAccountId) {
    return transport === "web" &&
      current.webAccountId === reminder.sourceWhatsappWebAccountId;
  }
  if (reminder.sourcePhoneNumberId) {
    return transport === "meta" &&
      current.phoneNumberId === reminder.sourcePhoneNumberId;
  }
  return false;
}
