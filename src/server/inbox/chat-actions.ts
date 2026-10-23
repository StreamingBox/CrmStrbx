import { and, eq, inArray, isNotNull, notExists, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { deleteMediaFile } from "@/server/whatsapp/media";

const SYSTEM_MARKERS = {
  archived: { name: "Archivado", nameKey: "archivado", color: "gray" },
  favorite: { name: "Favoritos", nameKey: "favoritos", color: "amber" },
} as const;

export type ConversationSystemMarker = keyof typeof SYSTEM_MARKERS;

/**
 * Persist CRM-only states using the existing conversation tag tables. This
 * avoids a separate state migration while keeping the markers shared between
 * team members and browser sessions.
 */
export async function setConversationSystemMarker(
  organizationId: string,
  conversationId: string,
  marker: ConversationSystemMarker,
  enabled: boolean
) {
  const db = getDb();
  const definition = SYSTEM_MARKERS[marker];

  await db.transaction(async (tx) => {
    let [tag] = await tx
      .select({ id: schema.conversationTag.id })
      .from(schema.conversationTag)
      .where(
        and(
          eq(schema.conversationTag.organizationId, organizationId),
          eq(schema.conversationTag.nameKey, definition.nameKey)
        )
      )
      .limit(1);

    if (!tag && enabled) {
      const candidate = {
        id: newId("conversationTag"),
        organizationId,
        ...definition,
        createdAt: new Date(),
      };
      try {
        await tx.insert(schema.conversationTag).values(candidate);
        tag = { id: candidate.id };
      } catch {
        // Another tab may have created the reserved marker concurrently.
        [tag] = await tx
          .select({ id: schema.conversationTag.id })
          .from(schema.conversationTag)
          .where(
            and(
              eq(schema.conversationTag.organizationId, organizationId),
              eq(schema.conversationTag.nameKey, definition.nameKey)
            )
          )
          .limit(1);
        if (!tag) throw new Error("No se pudo crear la etiqueta del chat");
      }
    }

    if (tag && enabled) {
      await tx
        .insert(schema.conversationTagAssignment)
        .values({
          id: newId("conversationTagAssignment"),
          organizationId,
          conversationId,
          tagId: tag.id,
          createdAt: new Date(),
        })
        .onDuplicateKeyUpdate({ set: { tagId: tag.id } });
    } else if (tag) {
      await tx
        .delete(schema.conversationTagAssignment)
        .where(
          and(
            eq(schema.conversationTagAssignment.organizationId, organizationId),
            eq(schema.conversationTagAssignment.conversationId, conversationId),
            eq(schema.conversationTagAssignment.tagId, tag.id)
          )
        );
    }

    await tx
      .update(schema.conversation)
      .set({ updatedAt: new Date() })
      .where(
        and(
          eq(schema.conversation.organizationId, organizationId),
          eq(schema.conversation.id, conversationId)
        )
      );
  });
}

/** Clear the CRM copy and its unshared media, but keep the contact and thread. */
export async function clearConversationHistory(
  organizationId: string,
  conversationId: string
) {
  const db = getDb();
  const result = await db.transaction(async (tx) => {
    const [conversation] = await tx
      .select({ id: schema.conversation.id })
      .from(schema.conversation)
      .where(
        scoped(
          schema.conversation.organizationId,
          organizationId,
          eq(schema.conversation.id, conversationId),
          eq(schema.conversation.isTest, false)
        )
      )
      .limit(1);
    if (!conversation) return null;

    const media = await tx
      .selectDistinct({ id: schema.message.mediaAssetId })
      .from(schema.message)
      .where(
        scoped(
          schema.message.organizationId,
          organizationId,
          eq(schema.message.conversationId, conversationId),
          isNotNull(schema.message.mediaAssetId)
        )
      );
    const candidates = [...new Set(media.map((row) => row.id).filter((id): id is string => Boolean(id)))];

    await tx
      .delete(schema.message)
      .where(
        and(
          eq(schema.message.organizationId, organizationId),
          eq(schema.message.conversationId, conversationId)
        )
      );

    const unused = candidates.length
      ? await tx
          .select({ id: schema.mediaAsset.id })
          .from(schema.mediaAsset)
          .where(
            and(
              eq(schema.mediaAsset.organizationId, organizationId),
              inArray(schema.mediaAsset.id, candidates),
              notExists(
                tx
                  .select({ one: sql`1` })
                  .from(schema.message)
                  .where(eq(schema.message.mediaAssetId, schema.mediaAsset.id))
              ),
              notExists(
                tx
                  .select({ one: sql`1` })
                  .from(schema.adAttribution)
                  .where(eq(schema.adAttribution.imageAssetId, schema.mediaAsset.id))
              )
            )
          )
      : [];

    if (unused.length) {
      await tx
        .delete(schema.mediaAsset)
        .where(
          and(
            eq(schema.mediaAsset.organizationId, organizationId),
            inArray(schema.mediaAsset.id, unused.map((asset) => asset.id))
          )
        );
    }

    await tx
      .update(schema.conversation)
      .set({
        unreadCount: 0,
        lastMessageAt: null,
        lastInboundAt: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.conversation.organizationId, organizationId),
          eq(schema.conversation.id, conversationId)
        )
      );

    return { mediaIds: unused.map((asset) => asset.id) };
  });

  if (result?.mediaIds.length) {
    await Promise.allSettled(
      result.mediaIds.map((id) => deleteMediaFile(organizationId, id))
    );
  }
  return result;
}
