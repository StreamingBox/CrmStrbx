import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { newId } from "@/lib/db/ids";
import { getDb, schema } from "@/lib/db";
import { serializeConversation, getConversation } from "@/server/inbox/queries";
import { publish } from "@/server/events/bus";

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
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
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
