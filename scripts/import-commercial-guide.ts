/** Importa una guía del dueño; no imprime su contenido ni secretos. Sin --apply solo previsualiza. */
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import { commercialGuideContent } from "@/server/agent-guide/content";

async function main() {
  const sourcePath = process.argv[2];
  if (!sourcePath || sourcePath.startsWith("--")) throw new Error("Falta la ruta de la guía");
  const source = await readFile(sourcePath, "utf8");
  const db = getDb();
  const organizations = await db.select({ id: schema.organization.id }).from(schema.organization).limit(2);
  if (organizations.length !== 1) throw new Error("El importador requiere una instancia de un solo negocio");
  const org = organizations[0]!;
  const [profile] = await db.select().from(schema.agentProfile).where(eq(schema.agentProfile.organizationId, org.id)).limit(1);
  if (!profile) throw new Error("Falta el perfil del agente");
  const data = commercialGuideContent(source, profile);
  const sourceHash = createHash("sha256").update(source).digest("hex");
  const id = `kb_guide_${createHash("sha256").update(org.id).digest("hex").slice(0,20)}`;
  const [previous] = await db.select().from(schema.kbEntry).where(and(eq(schema.kbEntry.id, id), eq(schema.kbEntry.organizationId, org.id))).limit(1);
  console.log(JSON.stringify({ source: path.basename(sourcePath), sha256: sourceHash, characters: data.content.length, role: data.role, apply: process.argv.includes("--apply") }));
  if (!process.argv.includes("--apply")) return;
  if (!/^[a-zA-Z0-9_-]+$/.test(org.id)) throw new Error("Id de organización no compatible con almacenamiento");
  const directory = path.join("/data/agent-guides", org.id);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(path.join(directory, `backup-${Date.now()}.json`), JSON.stringify({ profile, previous, sourceHash }), { mode: 0o600, flag: "wx" });
  await writeFile(path.join(directory, "FLUJO-DE-ATENCION-COMERCIAL.md"), source, { mode: 0o600 });
  await db.transaction(async (tx) => {
    if (previous) await tx.update(schema.kbEntry).set({ content: data.content, updatedAt: new Date() }).where(and(eq(schema.kbEntry.id, id), eq(schema.kbEntry.organizationId, org.id)));
    else await tx.insert(schema.kbEntry).values({ id, organizationId: org.id, kind: "block", content: data.content });
    await tx.update(schema.agentProfile).set({ instructions: data.instructions, escalationRules: data.escalationRules, role: data.role, tools: data.tools, updatedAt: new Date() })
      .where(and(eq(schema.agentProfile.id, profile.id), eq(schema.agentProfile.organizationId, org.id)));
  });
  console.log("Guía cargada y perfil comercial preparado. Nombre, saludo, tono e interruptor conservados. La copia local no se sincroniza sola: repetir la importación al actualizarla.");
}
main().then(() => getSql().end()).catch(async () => { console.error("No se importó la guía; revisa el archivo y los límites del perfil. No se muestran datos privados."); await getSql().end(); process.exitCode = 1; });
