import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { deleteMediaFile, saveMediaFile } from "@/server/whatsapp/media";
import { publish } from "@/server/events/bus";

const MAX_PROFILE_PHOTO_BYTES = 1024 * 1024;
const MAX_REDIRECTS = 3;
const ALLOWED_PROFILE_HOSTS = new Set(["pps.whatsapp.net", "mmg.whatsapp.net"]);
const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

export type WhatsappProfilePicture = {
  data: Buffer;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
};

export function isWhatsappProfilePictureUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      ALLOWED_PROFILE_HOSTS.has(url.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

/** Descarga controlada: URL/redirect allowlist, MIME cerrado, timeout y máximo 1 MiB. */
export async function downloadWhatsappProfilePicture(
  value: string,
  fetcher: typeof fetch = fetch
): Promise<WhatsappProfilePicture | null> {
  if (!isWhatsappProfilePictureUrl(value)) return null;

  let url = new URL(value);
  let response: Response | null = null;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    try {
      response = await fetcher(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return null;
    }

    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const location = response.headers.get("location");
    if (!location || redirects === MAX_REDIRECTS) return null;
    try {
      url = new URL(location, url);
    } catch {
      return null;
    }
    if (!isWhatsappProfilePictureUrl(url.toString())) return null;
  }

  if (!response?.ok || !response.body) return null;
  const mimeType = (response.headers.get("content-type") ?? "")
    .split(";")[0]
    ?.trim()
    .toLowerCase();
  if (!mimeType || !ALLOWED_MIMES.has(mimeType)) return null;

  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > MAX_PROFILE_PHOTO_BYTES) return null;

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      size += chunk.byteLength;
      if (size > MAX_PROFILE_PHOTO_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(chunk);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }

  if (size === 0) return null;
  return {
    data: Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))),
    mimeType: mimeType as WhatsappProfilePicture["mimeType"],
  };
}

async function findContact(input: {
  organizationId: string;
  identity: string;
  phone: string | null;
}) {
  const db = getDb();
  const [exact] = await db
    .select()
    .from(schema.contact)
    .where(
      scoped(
        schema.contact.organizationId,
        input.organizationId,
        eq(schema.contact.channel, "whatsapp"),
        eq(schema.contact.isGroup, false),
        eq(schema.contact.waIdentity, input.identity)
      )
    )
    .limit(1);
  if (exact) return exact;
  if (!input.phone) return null;

  const byPhone = await db
    .select()
    .from(schema.contact)
    .where(
      scoped(
        schema.contact.organizationId,
        input.organizationId,
        eq(schema.contact.channel, "whatsapp"),
        eq(schema.contact.isGroup, false),
        eq(schema.contact.phone, input.phone)
      )
    )
    .limit(2);
  // Un LID puede no estar vinculado unívocamente al teléfono; nunca se asigna
  // la foto a una persona si el número coincide con más de un registro.
  return byPhone.length === 1 ? byPhone[0] ?? null : null;
}

function extensionFor(mimeType: WhatsappProfilePicture["mimeType"]): string {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

async function removeOldAsset(organizationId: string, assetId: string) {
  const db = getDb();
  const [asset] = await db
    .select({ id: schema.mediaAsset.id })
    .from(schema.mediaAsset)
    .where(
      scoped(
        schema.mediaAsset.organizationId,
        organizationId,
        eq(schema.mediaAsset.id, assetId)
      )
    )
    .limit(1);
  if (!asset) return;
  await deleteMediaFile(organizationId, assetId).catch(() => {});
  await db
    .delete(schema.mediaAsset)
    .where(
      scoped(
        schema.mediaAsset.organizationId,
        organizationId,
        eq(schema.mediaAsset.id, assetId)
      )
    );
}

export async function cacheWhatsappProfilePicture(input: {
  organizationId: string;
  identity: string;
  phone: string | null;
  url: string | undefined;
  /** Repara un asset local perdido aunque WhatsApp conserve la misma URL. */
  force?: boolean;
}): Promise<boolean> {
  if (!input.url || !input.identity) return false;
  const hash = createHash("sha256").update(input.url).digest("hex");
  const contact = await findContact(input);
  if (!contact || (!input.force && contact.profilePhotoHash === hash)) return false;

  const picture = await downloadWhatsappProfilePicture(input.url);
  if (!picture) return false;

  const db = getDb();
  const assetId = newId("mediaAsset");
  const oldAssetId = contact.profilePhotoAssetId;
  let saved = false;
  try {
    const storagePath = await saveMediaFile(
      input.organizationId,
      assetId,
      picture.data,
      picture.mimeType
    );
    saved = true;
    await db.insert(schema.mediaAsset).values({
      id: assetId,
      organizationId: input.organizationId,
      kind: "image",
      waMediaId: null,
      mimeType: picture.mimeType,
      fileName: `perfil-${contact.id}.${extensionFor(picture.mimeType)}`,
      fileSize: picture.data.byteLength,
      caption: null,
      payload: { source: "whatsapp-web-profile" },
      storagePath,
      fetchStatus: "available",
    });

    const [updated] = await db
      .update(schema.contact)
      .set({ profilePhotoAssetId: assetId, profilePhotoHash: hash })
      .where(
        scoped(
          schema.contact.organizationId,
          input.organizationId,
          eq(schema.contact.id, contact.id)
        )
      );
    if (updated.affectedRows !== 1) {
      throw new Error("No se pudo asignar la foto al contacto");
    }

    if (oldAssetId && oldAssetId !== assetId) {
      await removeOldAsset(input.organizationId, oldAssetId).catch(() => {});
    }
    publish(input.organizationId, {
      type: "contact.avatar.updated",
      data: { contactId: contact.id, profilePhotoUrl: `/api/media/${assetId}` },
    });
    return true;
  } catch {
    if (saved) await deleteMediaFile(input.organizationId, assetId).catch(() => {});
    await db
      .delete(schema.mediaAsset)
      .where(
        and(
          eq(schema.mediaAsset.organizationId, input.organizationId),
          eq(schema.mediaAsset.id, assetId)
        )
      )
      .catch(() => {});
    return false;
  }
}
