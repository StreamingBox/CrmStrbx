import { createHash } from "node:crypto";
import { lstat, readFile, rm } from "node:fs/promises";
import { and, asc, eq, gt } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { configDelBucket, almacenActivo, llaveDeMedia, rutaEnDisco } from "@/lib/storage/medios";
import { obtenerObjeto, ponerObjeto } from "@/lib/storage/objetos";

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const apply = process.argv.includes("--apply");
const deleteLocal = process.argv.includes("--delete-local");
const organizationId = arg("organization") ?? "";
const limit = Number(arg("limit") ?? 100);
let cursor = arg("after") ?? "";
const maxBytes = 64 * 1024 * 1024;
const hash = (data: Buffer) => createHash("sha256").update(data).digest("hex");

async function main() {
  if (!/^[a-z0-9_-]{1,200}$/i.test(organizationId) || !Number.isSafeInteger(limit) || limit < 1 || limit > 1000
    || (cursor && !/^[a-z0-9_-]{1,200}$/i.test(cursor)) || (deleteLocal && !apply)) {
    throw new Error("Usa --organization=ID [--limit=100] [--after=ID] [--apply] [--delete-local]");
  }
  const config = configDelBucket();
  if (apply && (!config || almacenActivo() !== "bucket")) {
    throw new Error("Configura y activa MEDIA_STORE=bucket antes de aplicar");
  }
  const rows = await getDb().select({
    id: schema.mediaAsset.id, path: schema.mediaAsset.storagePath,
    mime: schema.mediaAsset.mimeType, createdAt: schema.mediaAsset.createdAt,
  }).from(schema.mediaAsset).where(scoped(schema.mediaAsset.organizationId, organizationId,
    eq(schema.mediaAsset.fetchStatus, "available"), gt(schema.mediaAsset.id, cursor)
  )).orderBy(asc(schema.mediaAsset.id)).limit(limit);
  const counts = { inspected: 0, verified: 0, removed: 0, skipped: 0, failed: 0 };
  for (const row of rows) {
    cursor = row.id;
    counts.inspected++;
    if (!/^ma_[a-z0-9]{20}$/.test(row.id) || row.path !== llaveDeMedia(organizationId, row.id)) {
      counts.skipped++; continue;
    }
    const file = rutaEnDisco(organizationId, row.id);
    try {
      const before = await lstat(file);
      if (!before.isFile() || before.size > maxBytes) { counts.skipped++; continue; }
      if (!apply || !config) continue;
      const data = await readFile(file);
      const key = llaveDeMedia(organizationId, row.id);
      let remote = await obtenerObjeto(config, key);
      if (remote === null) {
        await ponerObjeto(config, key, data, row.mime ?? undefined);
        remote = await obtenerObjeto(config, key);
      }
      if (!remote || hash(remote) !== hash(data)) { counts.failed++; continue; }
      counts.verified++;
      const ageDays = (Date.now() - row.createdAt.getTime()) / 86_400_000;
      if (deleteLocal && ageDays >= 7) {
        const after = await lstat(file);
        if (after.isFile() && after.ino === before.ino && after.dev === before.dev
          && after.size === before.size && after.mtimeMs === before.mtimeMs) {
          await rm(file); counts.removed++;
        } else counts.skipped++;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") counts.skipped++;
      else counts.failed++;
    }
  }
  console.log(JSON.stringify({ ...counts, nextAfter: cursor, done: rows.length < limit, mode: apply ? "apply" : "dry-run" }));
  if (counts.failed) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Error de migración");
  process.exitCode = 1;
}).finally(async () => { await getSql().end(); });
