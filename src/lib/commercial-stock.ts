import { z } from "zod";
import type { PlatformPrice } from "./platform-prices";

export const COMMERCIAL_STOCK_MAX_AGE_MS = 150_000;
const snapshotSchema = z.object({
  version: z.literal(1), organizationId: z.string().min(1), verifiedAt: z.string(),
  items: z.array(z.object({
    key: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/),
    platformId: z.number().int().positive(), platformName: z.string().min(1),
    durationDays: z.number().int().positive(), available: z.number().int().nonnegative(),
  }).strict()).max(200),
}).strict();

/** Con fuente automática, nunca se usa la casilla manual como respaldo. */
export function resolveInventoryStock<T extends Pick<PlatformPrice, "shortcut" | "durationDays" | "stockAvailable">>(
  platforms: T[], organizationId: string, input: unknown, now = Date.now(),
) {
  const parsed = snapshotSchema.safeParse(input);
  const timestamp = parsed.success ? Date.parse(parsed.data.verifiedAt) : NaN;
  const fresh = parsed.success && parsed.data.organizationId === organizationId &&
    Number.isFinite(timestamp) && timestamp <= now + 5_000 && now - timestamp <= COMMERCIAL_STOCK_MAX_AGE_MS &&
    new Set(parsed.data.items.map((item) => item.key)).size === parsed.data.items.length;
  return platforms.map((platform) => {
    const item = fresh ? parsed.data.items.find((entry) => entry.key === platform.shortcut && entry.durationDays === platform.durationDays) : undefined;
    return { ...platform, stockAvailable: Boolean(item && item.available > 0),
      stockSource: item ? "inventory" as const : "unavailable" as const,
      stockCount: item?.available ?? null, stockVerifiedAt: item && parsed.success ? parsed.data.verifiedAt : null };
  });
}
