import { describe, expect, it } from "vitest";
import { whatsappDeliveryAddressAvailable } from "@/lib/whatsapp-delivery-address";

const base = {
  channel: "whatsapp" as const,
  isGroup: false,
  phone: null,
  waIdentity: "",
  waUserId: null,
};

describe("destino de entrega WhatsApp", () => {
  it("permite un chat Web con LID aunque el CRM no muestre teléfono", () => {
    expect(whatsappDeliveryAddressAvailable(
      { ...base, waIdentity: "8439211@lid" },
      "web"
    )).toBe(true);
  });

  it("permite un chat Web con JID telefónico o identidad numérica", () => {
    expect(whatsappDeliveryAddressAvailable(
      { ...base, waIdentity: "573001234567@c.us" },
      "web"
    )).toBe(true);
    expect(whatsappDeliveryAddressAvailable(
      { ...base, waIdentity: "+573001234567" },
      "web"
    )).toBe(true);
  });

  it("permite BSUID en Cloud API, pero no un LID que ese transporte no puede usar", () => {
    expect(whatsappDeliveryAddressAvailable(
      { ...base, waIdentity: "bsuid:123", waUserId: "123" },
      "meta"
    )).toBe(true);
    expect(whatsappDeliveryAddressAvailable(
      { ...base, waIdentity: "8439211@lid" },
      "meta"
    )).toBe(false);
  });

  it("no considera destino un grupo, otro canal ni una identidad mal formada", () => {
    expect(whatsappDeliveryAddressAvailable(
      { ...base, isGroup: true, waIdentity: "group@g.us" },
      "web"
    )).toBe(false);
    expect(whatsappDeliveryAddressAvailable(
      { ...base, channel: "instagram", waIdentity: "123456789" },
      "web"
    )).toBe(false);
    expect(whatsappDeliveryAddressAvailable(
      { ...base, waIdentity: "abc12345678" },
      "web"
    )).toBe(false);
  });
});
