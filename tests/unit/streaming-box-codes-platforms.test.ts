import { describe, expect, it } from "vitest";
import { CODE_PLATFORMS, findCodePlatformForSubscription } from "@/lib/streaming-box-codes/platforms";

describe("plataformas de códigos", () => {
  it("muestra solo las plataformas con flujo de código configurado", () => {
    expect(CODE_PLATFORMS.map((platform) => platform.slug)).toEqual([
      "chat-gpt-cuenta-personal-solo-un-dispositivo",
      "spotify",
      "netflix",
      "prime",
      "disney",
      "youtube-premium-totp",
      "apple-tv",
    ]);
  });

  it("asocia nombres de productos con la plataforma de código correcta", () => {
    expect(findCodePlatformForSubscription("Disney Premium")?.slug).toBe("disney");
    expect(findCodePlatformForSubscription("Netflix Miembro Extra")?.slug).toBe("netflix");
    expect(findCodePlatformForSubscription("Amazon Prime Video")?.slug).toBe("prime");
    expect(findCodePlatformForSubscription("Apple TV")?.slug).toBe("apple-tv");
  });

  it("no confunde servicios sin flujo de código compatible", () => {
    expect(findCodePlatformForSubscription("Paramount Plus")).toBeNull();
    expect(findCodePlatformForSubscription("YouTube Music")).toBeNull();
  });
});
