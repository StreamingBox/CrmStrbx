import { and, eq, lte, gt } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { scoped } from "@/lib/db/tenant";

export type GoogleContactsCredentials = {
  organizationId: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  accountEmail: string;
  status: "connected" | "error";
  lastSyncAt: Date | null;
};

export type OAuthAttempt = {
  id: string;
  organizationId: string;
  userId: string;
  clientId: string;
  clientSecret: string;
};

export async function getGoogleContactsCredentials(
  organizationId: string
): Promise<GoogleContactsCredentials | null> {
  const [row] = await getDb()
    .select()
    .from(schema.googleContactsCredentials)
    .where(scoped(schema.googleContactsCredentials.organizationId, organizationId))
    .limit(1);
  if (!row) return null;
  return {
    organizationId: row.organizationId,
    clientId: row.clientId,
    clientSecret: decryptSecret({
      cipher: row.clientSecretCipher,
      iv: row.clientSecretIv,
      tag: row.clientSecretTag,
    }),
    refreshToken: decryptSecret({
      cipher: row.refreshTokenCipher,
      iv: row.refreshTokenIv,
      tag: row.refreshTokenTag,
    }),
    accountEmail: row.accountEmail,
    status: row.status,
    lastSyncAt: row.lastSyncAt,
  };
}

export async function googleContactsPublicStatus(organizationId: string) {
  const [row] = await getDb()
    .select({
      status: schema.googleContactsCredentials.status,
      accountEmail: schema.googleContactsCredentials.accountEmail,
      lastSyncAt: schema.googleContactsCredentials.lastSyncAt,
    })
    .from(schema.googleContactsCredentials)
    .where(scoped(schema.googleContactsCredentials.organizationId, organizationId))
    .limit(1);
  return row ?? null;
}

export async function saveGoogleContactsCredentials(input: {
  organizationId: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  accountEmail: string;
}): Promise<void> {
  const secret = encryptSecret(input.clientSecret);
  const refresh = encryptSecret(input.refreshToken);
  await getDb()
    .insert(schema.googleContactsCredentials)
    .values({
      id: newId("googleContactsCredentials"),
      organizationId: input.organizationId,
      clientId: input.clientId,
      clientSecretCipher: secret.cipher,
      clientSecretIv: secret.iv,
      clientSecretTag: secret.tag,
      refreshTokenCipher: refresh.cipher,
      refreshTokenIv: refresh.iv,
      refreshTokenTag: refresh.tag,
      accountEmail: input.accountEmail,
      status: "connected",
    })
    .onDuplicateKeyUpdate({
      set: {
        clientId: input.clientId,
        clientSecretCipher: secret.cipher,
        clientSecretIv: secret.iv,
        clientSecretTag: secret.tag,
        refreshTokenCipher: refresh.cipher,
        refreshTokenIv: refresh.iv,
        refreshTokenTag: refresh.tag,
        accountEmail: input.accountEmail,
        status: "connected",
        updatedAt: new Date(),
      },
    });
}

export async function markGoogleContactsError(organizationId: string): Promise<void> {
  await getDb()
    .update(schema.googleContactsCredentials)
    .set({ status: "error", updatedAt: new Date() })
    .where(scoped(schema.googleContactsCredentials.organizationId, organizationId));
}

export async function markGoogleContactsSynced(
  organizationId: string,
  at: Date
): Promise<void> {
  await getDb()
    .update(schema.googleContactsCredentials)
    .set({ lastSyncAt: at, status: "connected", updatedAt: at })
    .where(scoped(schema.googleContactsCredentials.organizationId, organizationId));
}

export async function deleteGoogleContactsCredentials(
  organizationId: string
): Promise<void> {
  await getDb()
    .delete(schema.googleContactsCredentials)
    .where(scoped(schema.googleContactsCredentials.organizationId, organizationId));
  // Un consumo pendiente no debe poder completar una conexión tras desconectar.
  await getDb()
    .delete(schema.googleContactsOauthAttempt)
    .where(scoped(schema.googleContactsOauthAttempt.organizationId, organizationId));
  await getDb()
    .delete(schema.googleContactsSync)
    .where(scoped(schema.googleContactsSync.organizationId, organizationId));
}

export async function createOAuthAttempt(input: {
  stateHash: string;
  organizationId: string;
  userId: string;
  clientId: string;
  clientSecret: string;
  expiresAt: Date;
}): Promise<void> {
  const db = getDb();
  const now = new Date();
  await db
    .delete(schema.googleContactsOauthAttempt)
    .where(
      and(
        scoped(schema.googleContactsOauthAttempt.organizationId, input.organizationId),
        lte(schema.googleContactsOauthAttempt.expiresAt, now)
      )
    );
  await db
    .delete(schema.googleContactsOauthAttempt)
    .where(
      and(
        scoped(schema.googleContactsOauthAttempt.organizationId, input.organizationId),
        eq(schema.googleContactsOauthAttempt.userId, input.userId)
      )
    );
  const secret = encryptSecret(input.clientSecret);
  await db.insert(schema.googleContactsOauthAttempt).values({
    id: newId("googleContactsOauthAttempt"),
    stateHash: input.stateHash,
    organizationId: input.organizationId,
    userId: input.userId,
    clientId: input.clientId,
    clientSecretCipher: secret.cipher,
    clientSecretIv: secret.iv,
    clientSecretTag: secret.tag,
    expiresAt: input.expiresAt,
  });
}

/** Lee y consume el state atómicamente: no se puede reutilizar en otra sesión. */
export async function consumeOAuthAttempt(input: {
  stateHash: string;
  organizationId: string;
  userId: string;
  now?: Date;
}): Promise<OAuthAttempt | null> {
  const now = input.now ?? new Date();
  const db = getDb();
  const condition = and(
    eq(schema.googleContactsOauthAttempt.stateHash, input.stateHash),
    scoped(
      schema.googleContactsOauthAttempt.organizationId,
      input.organizationId,
      eq(schema.googleContactsOauthAttempt.userId, input.userId),
      gt(schema.googleContactsOauthAttempt.expiresAt, now)
    )
  );
  const [row] = await db
    .select()
    .from(schema.googleContactsOauthAttempt)
    .where(condition)
    .limit(1);
  if (!row) return null;
  const [deleted] = await db
    .delete(schema.googleContactsOauthAttempt)
    .where(and(condition, eq(schema.googleContactsOauthAttempt.id, row.id)));
  if (deleted.affectedRows !== 1) return null;
  return {
    id: row.id,
    organizationId: row.organizationId,
    userId: row.userId,
    clientId: row.clientId,
    clientSecret: decryptSecret({
      cipher: row.clientSecretCipher,
      iv: row.clientSecretIv,
      tag: row.clientSecretTag,
    }),
  };
}
