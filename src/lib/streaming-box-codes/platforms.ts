export type CodePlatform = { slug: string; label: string; icon: string };

/** Solo plataformas con una ruta de códigos implementada en el proveedor. */
export const CODE_PLATFORMS: CodePlatform[] = [
  { slug: "chat-gpt-cuenta-personal-solo-un-dispositivo", label: "ChatGPT Cuenta Personal", icon: "🤖" },
  { slug: "spotify", label: "Spotify", icon: "🎵" },
  { slug: "netflix", label: "Netflix", icon: "🎬" },
  { slug: "prime", label: "Prime Video", icon: "📦" },
  { slug: "disney", label: "Disney+", icon: "✨" },
  { slug: "youtube-premium-totp", label: "YouTube Premium", icon: "▶" },
  { slug: "apple-tv", label: "Apple TV", icon: "🍎" },
];

const PLATFORM_ALIASES: Record<string, string[]> = {
  "chat-gpt-cuenta-personal-solo-un-dispositivo": ["chatgptcuentapersonal"],
  spotify: ["spotify"],
  netflix: ["netflix"],
  prime: ["primevideo", "amazonprimevideo"],
  disney: ["disney"],
  "youtube-premium-totp": ["youtubepremium"],
  "apple-tv": ["appletv"],
};

function normalizePlatformName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function findCodePlatformForSubscription(name: string) {
  const normalizedName = normalizePlatformName(name);
  return CODE_PLATFORMS.find((platform) =>
    normalizedName === normalizePlatformName(platform.label) ||
    PLATFORM_ALIASES[platform.slug]?.some((alias) => normalizedName.startsWith(alias))
  ) ?? null;
}
