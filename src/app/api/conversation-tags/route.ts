import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { CONVERSATION_TAG_COLORS, conversationTagNameKey, isValidConversationTagName, normalizeConversationTagName } from "@/lib/conversation-tags";
import { newId } from "@/lib/db/ids";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  name: z.string().max(128),
  color: z.enum(CONVERSATION_TAG_COLORS),
});

export const GET = withAuth(async (session) => {
  const tags = await getDb()
    .select({
      id: schema.conversationTag.id,
      name: schema.conversationTag.name,
      color: schema.conversationTag.color,
    })
    .from(schema.conversationTag)
    .where(scoped(schema.conversationTag.organizationId, session.organizationId))
    .orderBy(asc(schema.conversationTag.name));

  return Response.json({ tags });
});

export const POST = withAuth(async (session, req: Request) => {
  const parsed = await parseBody(req, createSchema);
  if (!parsed.ok) return parsed.response;

  const name = normalizeConversationTagName(parsed.data.name);
  if (!isValidConversationTagName(name)) {
    return apiError(422, "invalid_name", "El nombre debe tener entre 1 y 32 caracteres");
  }
  const nameKey = conversationTagNameKey(name);
  const db = getDb();
  const existing = await db
    .select({ id: schema.conversationTag.id })
    .from(schema.conversationTag)
    .where(
      scoped(
        schema.conversationTag.organizationId,
        session.organizationId,
        eq(schema.conversationTag.nameKey, nameKey)
      )
    )
    .limit(1);
  if (existing[0]) {
    return apiError(409, "tag_exists", "Ya existe una etiqueta con ese nombre");
  }

  const tag = {
    id: newId("conversationTag"),
    organizationId: session.organizationId,
    name,
    nameKey,
    color: parsed.data.color,
    createdAt: new Date(),
  };
  try {
    await db.insert(schema.conversationTag).values(tag);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return apiError(409, "tag_exists", "Ya existe una etiqueta con ese nombre");
    }
    throw error;
  }

  return Response.json(
    { tag: { id: tag.id, name: tag.name, color: tag.color } },
    { status: 201 }
  );
});

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ER_DUP_ENTRY"
  );
}
