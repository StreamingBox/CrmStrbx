import { createHash } from "node:crypto";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { isAnimatedWebp, type ImportedSticker } from "@/lib/stickers";
import { ensureAssetAvailable, readMediaFile } from "./media";

/** Reutiliza exclusivamente copias de este negocio; no expone payloads de WhatsApp. */
export async function importedStickerLibrary(organizationId: string) {
  const rows = await getDb().select().from(schema.mediaAsset)
    .where(scoped(schema.mediaAsset.organizationId, organizationId, eq(schema.mediaAsset.kind, "sticker")))
    .orderBy(desc(schema.mediaAsset.createdAt), desc(schema.mediaAsset.id)).limit(500);
  const candidates = rows.filter((row) => row.fetchStatus === "available" && row.storagePath
    && row.fileSize !== null && row.fileSize <= 500 * 1024);
  const results: Array<{ hash: string; sticker: ImportedSticker } | null> = new Array(candidates.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, candidates.length) }, async () => {
    while (next < candidates.length) {
      const index = next++;
      const row = candidates[index]!;
      try {
        const data = await readMediaFile(organizationId, row.id);
        results[index] = { hash: createHash("sha256").update(data).digest("hex"),
          sticker: { assetId: row.id, url: `/api/media/${row.id}`, animated: isAnimatedWebp(data) } };
      } catch { /* Una copia ausente no oculta el resto de la colección. */ }
    }
  }));
  const hashes = new Set<string>();
  const stickers: ImportedSticker[] = [];
  for (const result of results) {
    if (!result || hashes.has(result.hash)) continue;
    hashes.add(result.hash);
    stickers.push(result.sticker);
  }
  return { stickers, unavailable: rows.filter((row) => row.fetchStatus !== "available").length };
}

export async function importedStickerFile(organizationId: string, assetId: string) {
  const [asset] = await getDb().select().from(schema.mediaAsset).where(scoped(
    schema.mediaAsset.organizationId, organizationId,
    eq(schema.mediaAsset.id, assetId), eq(schema.mediaAsset.kind, "sticker")
  )).limit(1);
  if (!asset) return null;
  const ready = asset.fetchStatus === "available" ? asset : await ensureAssetAvailable(organizationId, assetId);
  if (!ready || ready.fetchStatus !== "available") return null;
  const data = await readMediaFile(organizationId, assetId);
  return { data, mimeType: "image/webp", fileName: "sticker.webp" };
}

/** Recupera al reconectar, sin impedir que entren mensajes nuevos. */
export async function retryWhatsappStickers(organizationId: string, accountId: string) {
  const rows = await getDb().select({ id: schema.mediaAsset.id }).from(schema.mediaAsset)
    .where(scoped(schema.mediaAsset.organizationId, organizationId,
      eq(schema.mediaAsset.kind, "sticker"),
      inArray(schema.mediaAsset.fetchStatus, ["pending", "failed"]),
      sql`json_unquote(json_extract(${schema.mediaAsset.payload}, '$.whatsappWebAccountId')) = ${accountId}`
    )).limit(50);
  for (const row of rows) void ensureAssetAvailable(organizationId, row.id, true).catch(() => {});
  return rows.length;
}
