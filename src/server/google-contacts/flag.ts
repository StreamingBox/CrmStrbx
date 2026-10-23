/** Conector opcional de People API: ningún request a Google sin opt-in de VPS. */
export function googleContactsEnabled(): boolean {
  return process.env.GOOGLE_CONTACTS_SYNC === "on";
}
