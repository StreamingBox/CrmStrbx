import { describe, expect, it } from "vitest";
import { googleContactBiography } from "@/server/google-contacts/sync";

describe("mapeo de biografía a Google Contacts", () => {
  it("envía las notas como texto plano con el enum válido de People API", () => {
    expect(googleContactBiography("", "Llamar mañana")).toEqual({
      value: "--- Notas Strbx CRM ---\nLlamar mañana",
      contentType: "TEXT_PLAIN",
    });
  });

  it("preserva la biografía ajena al CRM y omite notas vacías", () => {
    expect(googleContactBiography("Información personal", null)).toEqual({
      value: "Información personal",
      contentType: "TEXT_PLAIN",
    });
    expect(googleContactBiography("", "  ")).toBeNull();
  });
});
