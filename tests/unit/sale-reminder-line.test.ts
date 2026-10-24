import { describe, expect, it } from "vitest";
import { isOriginalWhatsappLineAvailable } from "@/server/sales-reminders/line";

describe("isOriginalWhatsappLineAvailable", () => {
  it("permite Cloud API cuando sigue configurado el mismo número", () => {
    expect(isOriginalWhatsappLineAvailable(
      { sourceWhatsappWebAccountId: null, sourcePhoneNumberId: "phone-A" },
      "meta",
      { webAccountId: null, phoneNumberId: "phone-A" }
    )).toBe(true);
  });

  it("bloquea Cloud API si la organización cambió a otra línea", () => {
    expect(isOriginalWhatsappLineAvailable(
      { sourceWhatsappWebAccountId: null, sourcePhoneNumberId: "phone-A" },
      "meta",
      { webAccountId: null, phoneNumberId: "phone-B" }
    )).toBe(false);
  });

  it("permite WhatsApp Web por la cuenta QR que recibió el chat", () => {
    expect(isOriginalWhatsappLineAvailable(
      { sourceWhatsappWebAccountId: "qr-A", sourcePhoneNumberId: null },
      "web",
      { webAccountId: "qr-A", phoneNumberId: null }
    )).toBe(true);
  });

  it("bloquea WhatsApp Web si la conversación fue reasignada a otra cuenta", () => {
    expect(isOriginalWhatsappLineAvailable(
      { sourceWhatsappWebAccountId: "qr-A", sourcePhoneNumberId: null },
      "web",
      { webAccountId: "qr-B", phoneNumberId: null }
    )).toBe(false);
  });

  it("bloquea si cambió el transporte o nunca se guardó la línea original", () => {
    expect(isOriginalWhatsappLineAvailable(
      { sourceWhatsappWebAccountId: null, sourcePhoneNumberId: "phone-A" },
      "web",
      { webAccountId: "qr-A", phoneNumberId: null }
    )).toBe(false);
    expect(isOriginalWhatsappLineAvailable(
      { sourceWhatsappWebAccountId: null, sourcePhoneNumberId: null },
      "meta",
      { webAccountId: null, phoneNumberId: "phone-A" }
    )).toBe(false);
  });
});
