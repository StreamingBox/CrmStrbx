import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CODE_PLATFORMS, findCodePlatformForSubscription, shouldAutoRequestCodeForPlatform } from "@/lib/streaming-box-codes/platforms";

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
    expect(CODE_PLATFORMS.map((platform) => platform.logo)).toEqual([
      "/platform-icons/chatgpt.svg",
      "/platform-icons/spotify.svg",
      "/platform-icons/netflix.svg",
      "/platform-icons/prime-video.svg",
      "/platform-icons/disney-plus.svg",
      "/platform-icons/youtube.svg",
      "/platform-icons/apple-tv.svg",
    ]);
    for (const platform of CODE_PLATFORMS) {
      expect(existsSync(join(process.cwd(), "public", platform.logo.slice(1)))).toBe(true);
    }
  });

  it("solicita automáticamente para plataformas normales, pero espera el tipo elegido en Netflix", () => {
    expect(shouldAutoRequestCodeForPlatform("netflix")).toBe(false);
    expect(shouldAutoRequestCodeForPlatform("disney")).toBe(true);
    expect(shouldAutoRequestCodeForPlatform("apple-tv")).toBe(true);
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
