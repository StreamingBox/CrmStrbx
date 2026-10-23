import { afterEach, describe, expect, it } from "vitest";
import { googleContactsEnabled } from "@/server/google-contacts/flag";

describe("bandera de Google Contacts", () => {
  afterEach(() => {
    delete process.env.GOOGLE_CONTACTS_SYNC;
  });

  it("permanece apagada si el entorno no la activa explícitamente", () => {
    delete process.env.GOOGLE_CONTACTS_SYNC;
    expect(googleContactsEnabled()).toBe(false);
    process.env.GOOGLE_CONTACTS_SYNC = "true";
    expect(googleContactsEnabled()).toBe(false);
  });

  it("solo se enciende con el valor exacto on", () => {
    process.env.GOOGLE_CONTACTS_SYNC = "on";
    expect(googleContactsEnabled()).toBe(true);
  });
});
