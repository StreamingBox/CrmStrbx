export type CodePlatform = { slug: string; label: string; logo: string; logoClassName?: string };

/** Solo plataformas con una ruta de códigos implementada en el proveedor. */
export const CODE_PLATFORMS: CodePlatform[] = [
  { slug: "chat-gpt-cuenta-personal-solo-un-dispositivo", label: "ChatGPT Cuenta Personal", logo: "/platform-icons/chatgpt.svg" },
  { slug: "spotify", label: "Spotify", logo: "/platform-icons/spotify.svg" },
  { slug: "netflix", label: "Netflix", logo: "/platform-icons/netflix.svg" },
  { slug: "prime", label: "Prime Video", logo: "/platform-icons/prime-video.svg" },
  { slug: "disney", label: "Disney+", logo: "/platform-icons/disney-plus.svg" },
  { slug: "youtube-premium-totp", label: "YouTube Premium", logo: "/platform-icons/youtube.svg" },
  { slug: "apple-tv", label: "Apple TV", logo: "/platform-icons/apple-tv.svg", logoClassName: "brightness-0 invert" },
];

/** Netflix necesita que el operador elija Inicio, Aprobar o Temporal antes de consultar. */
export function shouldAutoRequestCodeForPlatform(platformSlug: string) {
  return platformSlug !== "netflix";
}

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
