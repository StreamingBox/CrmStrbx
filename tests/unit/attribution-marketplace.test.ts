import { describe, expect, it } from "vitest";
import { anuncioDeMarketplace } from "@/server/attribution/referral";

describe("anuncioDeMarketplace", () => {
  it("identifies a listing link as a Facebook Marketplace ad", () => {
    expect(
      anuncioDeMarketplace("Hola, me interesa https://www.facebook.com/marketplace/item/123456789/")
    ).toMatchObject({
      sourceType: "marketplace",
      headline: "Facebook Marketplace",
      sourceUrl: "https://www.facebook.com/marketplace/item/123456789/",
      ctwaClid: null,
    });
  });

  it("does not classify ordinary text or other links as an ad", () => {
    expect(anuncioDeMarketplace("Hola, ¿sigue disponible?")).toBeNull();
    expect(anuncioDeMarketplace("https://facebook.com/marketplace/")).toBeNull();
    expect(anuncioDeMarketplace("https://example.com/item/123")).toBeNull();
  });
});
