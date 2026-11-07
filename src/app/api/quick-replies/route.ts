import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { newId } from "@/lib/db/ids";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { prepareLinkedReply, resolveQuickReplyPrices, PlatformPriceError } from "@/server/platform-prices/service";
import {
  isValidQuickReplyShortcut,
  normalizeQuickReplyShortcut,
} from "@/lib/quick-replies";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  shortcut: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(4000),
});

export const GET = withAuth(async (session) => {
  const rows = await getDb()
    .select({
      id: schema.quickReply.id,
      shortcut: schema.quickReply.shortcut,
      body: schema.quickReply.body,
      createdAt: schema.quickReply.createdAt,
      updatedAt: schema.quickReply.updatedAt,
    })
    .from(schema.quickReply)
    .where(scoped(schema.quickReply.organizationId, session.organizationId))
    .orderBy(asc(schema.quickReply.shortcut));

  return Response.json({ quickReplies: await resolveQuickReplyPrices(session.organizationId, rows) }, { headers: { "cache-control": "no-store" } });
});

export const POST = withAuth(async (session, req: Request) => {
  const parsed = await parseBody(req, bodySchema);
  if (!parsed.ok) return parsed.response;

  const shortcut = normalizeQuickReplyShortcut(parsed.data.shortcut);
  if (!isValidQuickReplyShortcut(shortcut)) {
    return apiError(
      422,
      "invalid_shortcut",
      "Usa de 1 a 40 letras, números o guion bajo; empieza con letra o número"
    );
  }

  const db = getDb();
  const existing = await db
    .select({ id: schema.quickReply.id })
    .from(schema.quickReply)
    .where(
      scoped(
        schema.quickReply.organizationId,
        session.organizationId,
        eq(schema.quickReply.shortcut, shortcut)
      )
    )
    .limit(1);
  if (existing[0]) {
    return apiError(409, "shortcut_taken", "Ya existe una respuesta con ese atajo");
  }

  const now = new Date();
  let templateBody: string;
  try { templateBody = await prepareLinkedReply(session.organizationId, shortcut, parsed.data.body); }
  catch (error) {
    if (error instanceof PlatformPriceError) return apiError(422, "price_template", error.message);
    throw error;
  }
  const quickReply = {
    id: newId("quickReply"),
    organizationId: session.organizationId,
    shortcut,
    body: templateBody,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await db.insert(schema.quickReply).values(quickReply);
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return apiError(409, "shortcut_taken", "Ya existe una respuesta con ese atajo");
    }
    throw err;
  }

  return Response.json({ quickReply }, { status: 201 });
});

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === "ER_DUP_ENTRY"
  );
}
