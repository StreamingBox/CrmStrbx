import { eq, ne } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { listPlatformPrices, prepareLinkedReply, PlatformPriceError } from "@/server/platform-prices/service";
import {
  isValidQuickReplyShortcut,
  normalizeQuickReplyShortcut,
} from "@/lib/quick-replies";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
const bodySchema = z.object({
  shortcut: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(4000),
});

export const PUT = withAuth(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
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
  const ownScope = scoped(
    schema.quickReply.organizationId,
    session.organizationId,
    eq(schema.quickReply.id, id)
  );
  const current = await db
    .select({ id: schema.quickReply.id, shortcut: schema.quickReply.shortcut })
    .from(schema.quickReply)
    .where(ownScope)
    .limit(1);
  if (!current[0]) return apiError(404, "not_found", "Respuesta rápida no encontrada");
  if (shortcut !== current[0].shortcut && (await listPlatformPrices(session.organizationId)).some((platform) => platform.shortcut === current[0]?.shortcut)) {
    return apiError(409, "platform_linked", "El atajo está vinculado a una plataforma; edita su texto o su tarifa en Plataformas y precios");
  }
  let templateBody: string;
  try { templateBody = await prepareLinkedReply(session.organizationId, shortcut, parsed.data.body); }
  catch (error) {
    if (error instanceof PlatformPriceError) return apiError(422, "price_template", error.message);
    throw error;
  }

  const conflict = await db
    .select({ id: schema.quickReply.id })
    .from(schema.quickReply)
    .where(
      scoped(
        schema.quickReply.organizationId,
        session.organizationId,
        eq(schema.quickReply.shortcut, shortcut),
        ne(schema.quickReply.id, id)
      )
    )
    .limit(1);
  if (conflict[0]) {
    return apiError(409, "shortcut_taken", "Ya existe una respuesta con ese atajo");
  }

  const updatedAt = new Date();
  try {
    await db
      .update(schema.quickReply)
      .set({ shortcut, body: templateBody, updatedAt })
      .where(ownScope);
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return apiError(409, "shortcut_taken", "Ya existe una respuesta con ese atajo");
    }
    throw err;
  }

  return Response.json({ quickReply: { id, shortcut, body: templateBody, updatedAt } });
});

export const DELETE = withAuth(async (session, _req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const db = getDb();
  const ownScope = scoped(
    schema.quickReply.organizationId,
    session.organizationId,
    eq(schema.quickReply.id, id)
  );
  const existing = await db
    .select({ id: schema.quickReply.id, shortcut: schema.quickReply.shortcut })
    .from(schema.quickReply)
    .where(ownScope)
    .limit(1);
  if (!existing[0]) return apiError(404, "not_found", "Respuesta rápida no encontrada");
  if ((await listPlatformPrices(session.organizationId)).some((platform) => platform.shortcut === existing[0]?.shortcut && platform.enabled)) {
    return apiError(409, "platform_linked", "Desactiva primero la plataforma en Plataformas y precios");
  }

  await db.delete(schema.quickReply).where(ownScope);
  return Response.json({ ok: true });
});

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === "ER_DUP_ENTRY"
  );
}
