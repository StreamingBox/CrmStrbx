import { readFile, stat } from "node:fs/promises";
import { resolveInventoryStock } from "@/lib/commercial-stock";
import type { PlatformPrice } from "@/lib/platform-prices";

export function automaticStockEnabled() {
  return Boolean(process.env.COMMERCIAL_STOCK_PATH?.trim());
}

export async function applyInventoryStock<T extends PlatformPrice>(organizationId: string, platforms: T[]) {
  const path = process.env.COMMERCIAL_STOCK_PATH?.trim();
  if (!path) return platforms;
  let snapshot: unknown = null;
  try {
    if ((await stat(path)).size > 128_000) throw new Error("snapshot_too_large");
    snapshot = JSON.parse(await readFile(path, "utf8"));
  } catch { /* Un archivo ausente/incompleto se trata como stock desconocido. */ }
  return resolveInventoryStock(platforms, organizationId, snapshot);
}
