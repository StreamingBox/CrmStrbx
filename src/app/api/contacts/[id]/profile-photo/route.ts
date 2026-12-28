import { desc, eq, isNotNull } from "drizzle-orm";
import { apiError, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { cacheWhatsappProfilePicture } from "@/server/whatsapp-web/profile-pictures";
import { getWhatsappWebAccount } from "@/server/whatsapp-web/accounts";
import {
  getWhatsappRustProfilePictureUrl,
  whatsappRustAccountConfigured,
} from "@/server/whatsapp-rust/client";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
type CacheEntry = { expiresAt: number; pending: Promise<string | null> };
const profileRefreshes = globalThis as typeof globalThis & {
  __strbxProfilePhotoRefreshes?: Map<string, CacheEntry>;
};
const refreshCache = profileRefreshes.__strbxProfilePhotoRefreshes ??= new Map();
const REFRESH_CACHE_MS = 5 * 60_000;

function remoteJid(identity: string, phone: string | null): string | null {
  if (/^\d{1,30}@lid$/.test(identity)) return identity;
  if (/^\d{7,15}$/.test(identity)) return `${identity}@s.whatsapp.net`;
  const digits = phone?.replace(/\D/g, "") ?? "";
  return /^\d{7,15}$/.test(digits) ? `${digits}@s.whatsapp.net` : null;
}

async function refreshPhoto(organizationId: string, contactId: string): Promise<string | null> {
  const key = `${organizationId}:${contactId}`;
  const cached = refreshCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.pending;

  const pending = (async () => {
    const db = getDb();
    const [contact] = await db.select({
      id: schema.contact.id,
      channel: schema.contact.channel,
      identity: schema.contact.waIdentity,
      phone: schema.contact.phone,
    }).from(schema.contact).where(scoped(
      schema.contact.organizationId,
      organizationId,
      eq(schema.contact.id, contactId),
      eq(schema.contact.isGroup, false),
      eq(schema.contact.isSystem, false)
    )).limit(1);
    if (!contact || contact.channel !== "whatsapp") return null;

    const jid = remoteJid(contact.identity, contact.phone);
    if (!jid) return null;
    const conversations = await db.select({ accountId: schema.conversation.whatsappWebAccountId })
      .from(schema.conversation)
      .where(scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.contactId, contact.id),
        eq(schema.conversation.channel, "whatsapp"),
        eq(schema.conversation.isTest, false),
        isNotNull(schema.conversation.whatsappWebAccountId)
      ))
      .orderBy(desc(schema.conversation.lastMessageAt), desc(schema.conversation.createdAt))
      .limit(8);

    const accountIds = [...new Set(conversations.map((row) => row.accountId).filter((id): id is string => Boolean(id)))];
    const accounts = (await Promise.all(accountIds.map((id) => getWhatsappWebAccount(organizationId, id))))
      .flatMap((account) => account && account.connector === "rust" && whatsappRustAccountConfigured(account.id, account.phone)
        ? [account]
        : [])
      .slice(0, 4);
    const lookups = await Promise.allSettled(
      accounts.map((account) => getWhatsappRustProfilePictureUrl({ accountId: account.id, remoteJid: jid }))
    );
    const found = lookups.find(
      (result): result is PromiseFulfilledResult<string | null> =>
        result.status === "fulfilled" && Boolean(result.value)
    );
    const url = found?.value ?? null;
    if (url) {
      const updated = await cacheWhatsappProfilePicture({
        organizationId,
        identity: contact.identity,
        phone: contact.phone,
        url,
        force: true,
      });
      if (updated) {
        const [saved] = await db.select({ assetId: schema.contact.profilePhotoAssetId })
          .from(schema.contact).where(scoped(
            schema.contact.organizationId,
            organizationId,
            eq(schema.contact.id, contact.id)
          )).limit(1);
        return saved?.assetId ? `/api/media/${saved.assetId}` : null;
      }
    }
    return null;
  })();

  refreshCache.set(key, { expiresAt: Date.now() + REFRESH_CACHE_MS, pending });
  if (refreshCache.size > 2_000) {
    const now = Date.now();
    for (const [entryKey, entry] of refreshCache) {
      if (entry.expiresAt <= now) refreshCache.delete(entryKey);
    }
  }
  return pending;
}

export const POST = withAuth(async (session, _req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  if (!/^[\w.-]{1,64}$/.test(id)) return apiError(422, "invalid", "ID de contacto inválido");
  try {
    const profilePhotoUrl = await refreshPhoto(session.organizationId, id);
    return Response.json({ profilePhotoUrl });
  } catch {
    return apiError(503, "profile_photo_unavailable", "No se pudo recuperar la foto del contacto.");
  }
});
