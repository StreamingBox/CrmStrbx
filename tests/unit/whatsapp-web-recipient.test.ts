import { describe, expect, it } from "vitest";
import { whatsappWebIndividualRecipient } from "@/lib/whatsapp-web-recipient";

describe("destinatario individual QR", () => {
  it.each(["27947973005491@lid", "5491122334455@c.us"])(
    "conserva la identidad recibida %s incluso si el teléfono cambia", (waIdentity) => {
      expect(whatsappWebIndividualRecipient({ phone: "573001234567", waIdentity })).toBe(waIdentity);
    }
  );
  it("acepta un LID sin teléfono visible", () => {
    expect(whatsappWebIndividualRecipient({ phone: null, waIdentity: "27947973005491@lid" })).toBe("27947973005491@lid");
  });
  it("conserva el número argentino y limpia solo formato telefónico", () => {
    expect(whatsappWebIndividualRecipient({ phone: "+54 9 (11) 2233-4455", waIdentity: "5491122334455" })).toBe("5491122334455");
  });
  it("conserva la normalización mexicana compartida por la ingesta", () => {
    expect(whatsappWebIndividualRecipient({ phone: "5215512345678", waIdentity: "5215512345678" })).toBe("525512345678");
  });
  it.each(["bsuid:123456789", "120363012345678901@g.us", "abc123456789", "123", ""])(
    "no fabrica un teléfono a partir de una identidad no utilizable: %s", (waIdentity) => {
      expect(whatsappWebIndividualRecipient({ phone: null, waIdentity })).toBeNull();
    }
  );
});
