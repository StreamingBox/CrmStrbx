export type PlatformPrice = {
  id: string;
  name: string;
  shortcut: string;
  aliases: string[];
  priceCop: number;
  durationDays: number;
  enabled: boolean;
  stockAvailable: boolean;
  stockSource?: "inventory" | "unavailable";
  stockCount?: number | null;
  stockVerifiedAt?: string | null;
};

export function formatCop(amount: number): string {
  return new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 }).format(amount);
}

export function quotePlatformCombo(platforms: Pick<PlatformPrice, "name" | "priceCop" | "durationDays">[]): string {
  const sameDays = new Set(platforms.map((platform) => platform.durationDays)).size === 1;
  const names = platforms.map((platform) => sameDays ? platform.name : `${platform.name} (${platform.durationDays} días)`).join(" + ");
  return `${names}: $${formatCop(platforms.reduce((sum, platform) => sum + platform.priceCop, 0))} COP${sameDays ? ` por ${platforms[0]?.durationDays} días` : ""}.`;
}

/** Solo identifica importes explícitos de la oferta, nunca IDs ni medios de pago. */
export function priceTemplate(body: string): string {
  return body
    .replace(/((?:valor|precio|cuesta)\s*(?:de|es|:)?\s*\$?\s*)\d+(?:[.,]\d{3})*(?:\s*COP)?/gi, "$1{{precio}}")
    .replace(/\$\s*\d+(?:[.,]\d{3})*/g, "${{precio}}")
    .replace(/\b\d{1,3}\s*d[ií]as\b/gi, "{{dias}} días");
}

export function renderPlatformReply(body: string, platform: Pick<PlatformPrice, "name" | "priceCop" | "durationDays">): string {
  const rendered = body.replace(/\{\{(precio|dias|plataforma)\}\}/g, (_, key: string) =>
    key === "precio" ? formatCop(platform.priceCop) : key === "dias" ? String(platform.durationDays) : platform.name
  );
  // Dos productos con igual tarifa no deben confundirse al reconocer una oferta.
  return normalizePlatformAlias(rendered).includes(normalizePlatformAlias(platform.name))
    ? rendered : `${platform.name}: ${rendered}`;
}

export function validPriceTemplate(body: string): boolean {
  return body.includes("{{precio}}") && body.includes("{{dias}}")
    && !/\{\{(?!precio\}\}|dias\}\}|plataforma\}\})/.test(body);
}

/** Alias normalizados para comparar palabras completas también en el agente. */
export function normalizePlatformAlias(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
