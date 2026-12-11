import { normalizePlatformAlias } from "@/lib/platform-prices";

export function esRenovacionCuenta(text: string | null | undefined): boolean {
  const value = normalizePlatformAlias(text ?? "");
  if (/\bno (?:quiero |voy a |puedo )?(?:renovar|reactivar)\b/.test(value)) return false;
  return /\b(?:renovar(?:la|lo)?|renovacion|renovamos|reactivar(?:la|lo)?|reactivacion|activar de nuevo|(?:pagar|cancelar) (?:el|otro) mes)\b/.test(value)
    || /\b(?:mi|la) (?:pantalla|cuenta|suscripcion)\b.*\b(?:se vence|ya vencio)\b/.test(value);
}

export type RenewalOrder = { platform: string; expiresOn: string; orderCode: string };
export type PastOrder = RenewalOrder & { createdAt: Date };

const serviceAliases = [
  ["netflix"], ["disney"], ["amazon prime", "prime video", "prime", "amazon"], ["hbo max", "hbo", "max"],
  ["crunchyroll"], ["spotify"], ["paramount"], ["youtube"], ["vix"], ["oleada tv", "oleadatv", "oleada"], ["universal"],
];

function namesPlatform(text: string, name: string) {
  return Boolean(name) && ` ${text} `.includes(` ${name} `);
}

export function findRenewalOrder(text: string, receivedAt: string, orders: PastOrder[]): RenewalOrder | null {
  const before = new Date(receivedAt);
  const earlier = orders.filter((order) => order.createdAt <= before);
  const value = normalizePlatformAlias(text);
  const families = serviceAliases.filter((aliases) => aliases.some((alias) => namesPlatform(value, alias)));
  if (families.length > 1) return null;
  const fullMatches = earlier.filter((row) => namesPlatform(value, normalizePlatformAlias(row.platform)));
  const specific = fullMatches.filter((row) => !families[0]?.includes(normalizePlatformAlias(row.platform)));
  const matched = specific.length ? specific : families.length
    ? earlier.filter((row) => families[0]!.some((alias) => namesPlatform(normalizePlatformAlias(row.platform), alias)))
    : fullMatches;
  const candidates = matched.length || families.length ? matched
    : /\b(?:de|para)\s+(?!renovar\b|reactivar\b|pagar\b|este\b|la\b|el\b|mi\b|un\b|una\b)\w+/.test(value) ? [] : earlier;
  if (new Set(candidates.map((row) => normalizePlatformAlias(row.platform))).size !== 1) return null;
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bogota" }).format(before);
  const active = candidates.filter((row) => row.expiresOn >= day);
  const [latest] = [...(active.length ? active : candidates)].sort((a, b) => +b.createdAt - +a.createdAt);
  if (!latest || (active.length ? active : candidates.filter((row) => +row.createdAt === +latest.createdAt))
    .some((row) => row.orderCode !== latest.orderCode || row.expiresOn !== latest.expiresOn)) return null;
  return { platform: latest.platform, expiresOn: latest.expiresOn, orderCode: latest.orderCode };
}
