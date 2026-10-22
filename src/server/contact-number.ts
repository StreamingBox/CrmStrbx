import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/** Reserva atómicamente un rango y devuelve el primer número asignado. */
export async function reserveContactNumbers(
  organizationId: string,
  count = 1
): Promise<number> {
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
    await tx
      .update(schema.organization)
      .set({ lastContactNumber: last + count })
      .where(eq(schema.organization.id, organizationId));
    return last + 1;
  });
}
