import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { newId } from "@/lib/db/ids";
import { getDb, schema } from "@/lib/db";
import { serializeConversation, getConversation } from "@/server/inbox/queries";
import { publish } from "@/server/events/bus";
import { deferContactNumbersToGoogleSync } from "@/server/contact-number";

export const dynamic = "force-dynamic";

const assignmentSchema = z.object({
  tagIds: z.array(z.string().min(1).max(191)).max(50),
});

type Params = { params: Promise<{ id: string }> };

export const PUT = withAuth(async (session, req: Request, context: Params) => {
  const { id: conversationId } = await context.params;
  const parsed = await parseBody(req, assignmentSchema);
  if (!parsed.ok) return parsed.response;

  const tagIds = [...new Set(parsed.data.tagIds)];
  const db = getDb();
  const conversation = await db
    .select({
      id: schema.conversation.id,
      contactId: schema.conversation.contactId,
      isGroup: schema.contact.isGroup,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      and(
        eq(schema.contact.id, schema.conversation.contactId),
        eq(schema.contact.organizationId, schema.conversation.organizationId)
      )
    )
    .where(
      and(
        eq(schema.conversation.organizationId, session.organizationId),
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  if (!conversation[0]) {
    return apiError(404, "not_found", "Conversación no encontrada");
  }
  const contactId = conversation[0].contactId;
  const contactIsGroup = conversation[0].isGroup;

  const validTags = tagIds.length
    ? await db
        .select({ id: schema.conversationTag.id })
        .from(schema.conversationTag)
        .where(
          and(
            eq(schema.conversationTag.organizationId, session.organizationId),
            inArray(schema.conversationTag.id, tagIds)
          )
        )
    : [];
  if (validTags.length !== tagIds.length) {
    return apiError(422, "invalid_tags", "Una o más etiquetas no pertenecen a esta organización");
  }

  await db.transaction(async (tx) => {
    // El primer SELECT con bloqueo fija el orden de asignación en toda la
    // organización antes de leer la etiqueta o los números ya usados.
    await tx
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(eq(schema.organization.id, session.organizationId))
      .for("update");
    await tx
      .delete(schema.conversationTagAssignment)
      .where(
        and(
          eq(schema.conversationTagAssignment.organizationId, session.organizationId),
          eq(schema.conversationTagAssignment.conversationId, conversationId)
        )
      );
    if (tagIds.length) {
      await tx.insert(schema.conversationTagAssignment).values(
        tagIds.map((tagId) => ({
          id: newId("conversationTagAssignment"),
          organizationId: session.organizationId,
          conversationId,
          tagId,
          createdAt: new Date(),
        }))
      );
    }
    await tx
      .update(schema.conversation)
      .set({ updatedAt: new Date() })
      .where(
        and(
          eq(schema.conversation.organizationId, session.organizationId),
          eq(schema.conversation.id, conversationId)
        )
      );

    // La etiqueta vive en el chat; su número de revendedor queda estable en
    // el contacto para que también llegue a Contactos y a Google Contacts.
    const resellerTag = await tx
      .select({ id: schema.conversationTagAssignment.id })
      .from(schema.conversationTagAssignment)
      .innerJoin(
        schema.conversation,
        and(
          eq(schema.conversation.id, schema.conversationTagAssignment.conversationId),
          eq(schema.conversation.organizationId, schema.conversationTagAssignment.organizationId)
        )
      )
      .innerJoin(
        schema.conversationTag,
        and(
          eq(schema.conversationTag.id, schema.conversationTagAssignment.tagId),
          eq(schema.conversationTag.organizationId, schema.conversationTagAssignment.organizationId)
        )
      )
      .where(
        and(
          eq(schema.conversationTagAssignment.organizationId, session.organizationId),
          eq(schema.conversation.contactId, contactId),
          sql`lower(trim(${schema.conversationTag.name})) in ('revendedor', 'reveendedor')`
        )
      )
      .limit(1);

    const isReseller = !contactIsGroup && resellerTag.length > 0;
    const [contact] = await tx
      .select({
        clientNumber: schema.contact.clientNumber,
        isReseller: schema.contact.isReseller,
        resellerNumber: schema.contact.resellerNumber,
      })
      .from(schema.contact)
      .where(
        and(
          eq(schema.contact.organizationId, session.organizationId),
          eq(schema.contact.id, contactId)
        )
      )
      .for("update")
      .limit(1);

    if (isReseller) {
      let resellerNumber = contact?.resellerNumber ?? null;
      if (contact && deferContactNumbersToGoogleSync() && !contact.isReseller) {
        resellerNumber = null;
      } else if (contact && resellerNumber === null && !deferContactNumbersToGoogleSync()) {
        const assignedNumbers = await tx
          .select({ number: schema.contact.resellerNumber })
          .from(schema.contact)
          .where(
            and(
              eq(schema.contact.organizationId, session.organizationId),
              sql`${schema.contact.resellerNumber} is not null`
            )
          );
        const used = new Set(assignedNumbers.map((row) => row.number));
        resellerNumber = 1;
        while (used.has(resellerNumber)) resellerNumber++;
      }
      if (contact) {
        if (contact.clientNumber !== null) {
          await tx
            .insert(schema.recycledContactNumber)
            .ignore()
            .values({
              id: newId("recycledContactNumber"),
              organizationId: session.organizationId,
              clientNumber: contact.clientNumber,
            });
        }
        await tx
          .update(schema.contact)
          .set({
            isReseller: true,
            resellerNumber,
            clientNumber: null,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.contact.organizationId, session.organizationId),
              eq(schema.contact.id, contactId)
            )
          );
      }
    } else {
      if (contact) {
        let clientNumber = contact.clientNumber;
        if (deferContactNumbersToGoogleSync() && contact.isReseller) {
          clientNumber = null;
        } else if (contact.isReseller && clientNumber === null) {
          const [recycled] = await tx
            .select({ id: schema.recycledContactNumber.id, number: schema.recycledContactNumber.clientNumber })
            .from(schema.recycledContactNumber)
            .where(eq(schema.recycledContactNumber.organizationId, session.organizationId))
            .orderBy(asc(schema.recycledContactNumber.clientNumber))
            .limit(1)
            .for("update");
          if (recycled) {
            await tx
              .delete(schema.recycledContactNumber)
              .where(eq(schema.recycledContactNumber.id, recycled.id));
            clientNumber = recycled.number;
          } else {
            const [organization] = await tx
              .select({ last: schema.organization.lastContactNumber })
              .from(schema.organization)
              .where(eq(schema.organization.id, session.organizationId))
              .for("update");
            if (!organization) throw new Error("No se encontró la organización del contacto");
            clientNumber = organization.last + 1;
            await tx
              .update(schema.organization)
              .set({ lastContactNumber: clientNumber })
              .where(eq(schema.organization.id, session.organizationId));
          }
        }
        await tx
          .update(schema.contact)
          .set({ isReseller: false, clientNumber, updatedAt: new Date() })
          .where(
            and(
              eq(schema.contact.organizationId, session.organizationId),
              eq(schema.contact.id, contactId)
            )
          );
      }
    }
  });

  const updated = await getConversation(session.organizationId, conversationId);
  if (!updated) return apiError(404, "not_found", "Conversación no encontrada");
  const dto = serializeConversation(
    updated.conversation,
    updated.contact,
    null,
    null,
    updated.anuncio,
    updated.whatsappAccount,
    updated.tags
  );
  publish(session.organizationId, {
    type: "conversation.updated",
    data: { conversation: dto },
  });
  return Response.json({ tags: updated.tags });
});
