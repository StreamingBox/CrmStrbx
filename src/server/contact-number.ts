import { asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";

/** Reserva números de cliente atómicamente; primero consume números liberados. */
export async function reserveContactNumbers(
  organizationId: string,
  count = 1
): Promise<number[]> {
  if (!organizationId || !Number.isSafeInteger(count) || count < 1) {
    throw new Error("La reserva de consecutivos necesita organización y cantidad válidas");
  }

  return getDb().transaction(async (tx) => {
    const rows = await tx
      .select({ last: schema.organization.lastContactNumber })
      .from(schema.organization)
      .where(eq(schema.organization.id, organizationId))
      .limit(1)
      .for("update");
    const last = rows[0]?.last;
    if (last === undefined) {
      throw new Error("No se encontró la organización del contacto");
    }
    const recycled = await tx
      .select({
        id: schema.recycledContactNumber.id,
        number: schema.recycledContactNumber.clientNumber,
      })
      .from(schema.recycledContactNumber)
      .where(eq(schema.recycledContactNumber.organizationId, organizationId))
      .orderBy(asc(schema.recycledContactNumber.clientNumber))
      .limit(count)
      .for("update");

    if (recycled.length > 0) {
      await tx
        .delete(schema.recycledContactNumber)
        .where(
          inArray(schema.recycledContactNumber.id, recycled.map((row) => row.id))
        );
    }

    const remaining = count - recycled.length;
    if (remaining > 0) {
      await tx
        .update(schema.organization)
        .set({ lastContactNumber: last + remaining })
        .where(eq(schema.organization.id, organizationId));
    }

    return [
      ...recycled.map((row) => row.number),
      ...Array.from({ length: remaining }, (_, index) => last + index + 1),
    ];
  });
}

/** Devuelve al pool números reservados cuyo alta no llegó a completarse. */
export async function releaseContactNumbers(
  organizationId: string,
  numbers: number[]
): Promise<void> {
  const uniqueNumbers = [
    ...new Set(
      numbers.filter((number) => Number.isSafeInteger(number) && number > 0)
    ),
  ];
  if (!organizationId || uniqueNumbers.length === 0) return;

  await getDb()
    .insert(schema.recycledContactNumber)
    .ignore()
    .values(
      uniqueNumbers.map((clientNumber) => ({
        id: newId("recycledContactNumber"),
        organizationId,
        clientNumber,
      }))
    );
}
