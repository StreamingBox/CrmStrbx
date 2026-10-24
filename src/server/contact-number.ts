import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { googleContactsEnabled } from "@/server/google-contacts/flag";

export function deferContactNumbersToGoogleSync(): boolean {
  return googleContactsEnabled();
}

/** Reserva los números disponibles más bajos y los asigna sin saltar huecos. */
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
    const assignedRows = await tx
      .select({ number: schema.contact.clientNumber })
      .from(schema.contact)
      .where(
        and(
          eq(schema.contact.organizationId, organizationId),
          isNotNull(schema.contact.clientNumber)
        )
      );
    const used = new Set(assignedRows.flatMap((row) => row.number === null ? [] : [row.number]));
    const numbers: number[] = [];
    let candidate = 1;
    while (numbers.length < count) {
      if (!used.has(candidate)) {
        numbers.push(candidate);
        used.add(candidate);
      }
      candidate++;
    }

    const recycled = await tx
      .select({
        id: schema.recycledContactNumber.id,
        number: schema.recycledContactNumber.clientNumber,
      })
      .from(schema.recycledContactNumber)
      .where(eq(schema.recycledContactNumber.organizationId, organizationId))
      .orderBy(asc(schema.recycledContactNumber.clientNumber))
      .for("update");
    const recycledToDelete = recycled
      .filter((row) => numbers.includes(row.number))
      .map((row) => row.id);
    if (recycledToDelete.length > 0) {
      await tx
        .delete(schema.recycledContactNumber)
        .where(inArray(schema.recycledContactNumber.id, recycledToDelete));
    }

    const highest = numbers.at(-1)!;
    if (highest > last) {
      await tx
        .update(schema.organization)
        .set({ lastContactNumber: highest })
        .where(eq(schema.organization.id, organizationId));
    }
    return numbers;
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

/** Asigna el consecutivo solo después de que Google aceptó el contacto. */
export async function assignContactNumberAfterGoogleSync(
  organizationId: string,
  contactId: string
): Promise<typeof schema.contact.$inferSelect> {
  return getDb().transaction(async (tx) => {
    const [organization] = await tx
      .select({ last: schema.organization.lastContactNumber })
      .from(schema.organization)
      .where(eq(schema.organization.id, organizationId))
      .for("update")
      .limit(1);
    if (!organization) throw new Error("No se encontró la organización del contacto");

    const [contact] = await tx
      .select()
      .from(schema.contact)
      .where(and(eq(schema.contact.organizationId, organizationId), eq(schema.contact.id, contactId)))
      .for("update")
      .limit(1);
    if (!contact) throw new Error("No se encontró el contacto para asignarle consecutivo");
    // Una exclusión personal puede llegar mientras Google está creando o
    // actualizando el contacto. El número no se asigna si la marca cambió
    // mientras la sincronización esperaba la respuesta remota.
    if (contact.isGroup || contact.excludeFromGoogleSync) return contact;

    if (contact.isReseller) {
      let resellerNumber = contact.resellerNumber;
      if (resellerNumber === null) {
        const existing = await tx
          .select({ number: schema.contact.resellerNumber })
          .from(schema.contact)
          .where(
            and(
              eq(schema.contact.organizationId, organizationId),
              isNotNull(schema.contact.resellerNumber)
            )
          );
        const used = new Set(existing.flatMap((row) => row.number === null ? [] : [row.number]));
        resellerNumber = 1;
        while (used.has(resellerNumber)) resellerNumber++;
      }
      if (contact.clientNumber !== null) {
        await tx.insert(schema.recycledContactNumber).ignore().values({
          id: newId("recycledContactNumber"),
          organizationId,
          clientNumber: contact.clientNumber,
        });
      }
      await tx
        .update(schema.contact)
        .set({ clientNumber: null, resellerNumber, updatedAt: new Date() })
        .where(and(eq(schema.contact.organizationId, organizationId), eq(schema.contact.id, contactId)));
      return { ...contact, clientNumber: null, resellerNumber, updatedAt: new Date() };
    }

    let clientNumber = contact.clientNumber;
    if (clientNumber === null) {
      const assignedRows = await tx
        .select({ number: schema.contact.clientNumber })
        .from(schema.contact)
        .where(
          and(
            eq(schema.contact.organizationId, organizationId),
            isNotNull(schema.contact.clientNumber)
          )
        );
      const used = new Set(assignedRows.flatMap((row) => row.number === null ? [] : [row.number]));
      clientNumber = 1;
      while (used.has(clientNumber)) clientNumber++;
      const [recycled] = await tx
        .select({ id: schema.recycledContactNumber.id })
        .from(schema.recycledContactNumber)
        .where(
          and(
            eq(schema.recycledContactNumber.organizationId, organizationId),
            eq(schema.recycledContactNumber.clientNumber, clientNumber)
          )
        )
        .limit(1)
        .for("update");
      if (recycled) {
        await tx.delete(schema.recycledContactNumber).where(eq(schema.recycledContactNumber.id, recycled.id));
      }
      if (clientNumber > organization.last) {
        await tx
          .update(schema.organization)
          .set({ lastContactNumber: clientNumber })
          .where(eq(schema.organization.id, organizationId));
      }
    }
    await tx
      .update(schema.contact)
      .set({ clientNumber, resellerNumber: null, updatedAt: new Date() })
      .where(and(eq(schema.contact.organizationId, organizationId), eq(schema.contact.id, contactId)));
    return { ...contact, clientNumber, resellerNumber: null, updatedAt: new Date() };
  });
}

/** Libera el número si una migración falló o Google la omitió. */
export async function releaseContactNumberAfterGoogleFailure(
  organizationId: string,
  contactId: string
): Promise<typeof schema.contact.$inferSelect | null> {
  return getDb().transaction(async (tx) => {
    await tx
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(eq(schema.organization.id, organizationId))
      .for("update")
      .limit(1);
    const [contact] = await tx
      .select()
      .from(schema.contact)
      .where(and(eq(schema.contact.organizationId, organizationId), eq(schema.contact.id, contactId)))
      .for("update")
      .limit(1);
    if (!contact) return null;

    if (contact.clientNumber !== null) {
      await tx.insert(schema.recycledContactNumber).ignore().values({
        id: newId("recycledContactNumber"),
        organizationId,
        clientNumber: contact.clientNumber,
      });
    }
    if (contact.clientNumber !== null || contact.resellerNumber !== null) {
      await tx
        .update(schema.contact)
        .set({ clientNumber: null, resellerNumber: null, updatedAt: new Date() })
        .where(and(eq(schema.contact.organizationId, organizationId), eq(schema.contact.id, contactId)));
    }
    return { ...contact, clientNumber: null, resellerNumber: null, updatedAt: new Date() };
  });
}
