import { describe, expect, it } from "vitest";
import { saleReminderMessage } from "@/server/sales-reminders/message";

describe("mensaje de recordatorio de vencimiento", () => {
  it("agrupa varias cuentas en un solo texto y resalta plataforma y fecha para WhatsApp", () => {
    const message = saleReminderMessage([
      { platformName: "HBO Max", expiresOn: "2026-12-02" },
      { platformName: "Disney Premium", expiresOn: "2026-12-02" },
      { platformName: "Netflix", expiresOn: "2026-12-04" },
    ]);

    expect(message.match(/¡Hola!/g)).toHaveLength(1);
    expect(message).toContain("*HBO Max* vence el *2 de diciembre de 2026*");
    expect(message).toContain("*Disney Premium* vence el *2 de diciembre de 2026*");
    expect(message).toContain("*Netflix* vence el *4 de diciembre de 2026*");
    expect(message).toContain("¿Quieres renovar alguna?");
  });

  it("mantiene natural el mensaje para una sola cuenta", () => {
    expect(saleReminderMessage([
      { platformName: "Netflix", expiresOn: "2026-12-02" },
    ])).toContain("Te recordamos que esta cuenta está próxima a vencer:");
  });

  it("rechaza generar un mensaje sin cuentas", () => {
    expect(() => saleReminderMessage([])).toThrow("al menos una cuenta");
  });
});
