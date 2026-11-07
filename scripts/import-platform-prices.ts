import { getDb, getSql, schema } from "@/lib/db";
import { importApprovedPlatformPrices, listPlatformPrices } from "@/server/platform-prices/service";

async function main() {
  const organizations = await getDb().select({ id: schema.organization.id }).from(schema.organization).limit(2);
  if (organizations.length !== 1 || !organizations[0]) throw new Error("La importación requiere una única organización");
  const organizationId = organizations[0].id;
  if (!process.argv.includes("--apply")) {
    console.log(JSON.stringify({ applyRequired: true, existing: (await listPlatformPrices(organizationId)).length }));
    return;
  }
  const imported = await importApprovedPlatformPrices(organizationId);
  const platforms = await listPlatformPrices(organizationId);
  console.log(JSON.stringify({ imported, platforms: platforms.map(({ name, priceCop, durationDays }) => ({ name, priceCop, durationDays })) }));
}
main().catch(() => { console.error("No se pudo importar el catálogo; revisa las respuestas aprobadas y la migración"); process.exitCode = 1; })
  .finally(() => getSql().end());
