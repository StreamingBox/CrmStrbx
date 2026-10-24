import { createSign, createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const TOKEN_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

export type AndroidPushNotice = {
  kind: "new_message" | "reminder_sent";
};

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

function configuredServiceAccount(): ServiceAccount | null {
  if (process.env.ANDROID_PUSH !== "on") return null;
  const encoded = process.env.FCM_SERVICE_ACCOUNT_JSON_BASE64;
  if (!encoded) return null;
  try {
    const account = JSON.parse(Buffer.from(encoded, "base64").toString("utf8")) as Partial<ServiceAccount>;
    if (
      !account.project_id ||
      !/^[a-z0-9-]+$/.test(account.project_id) ||
      !account.client_email ||
      !account.private_key
    ) return null;
    return {
      project_id: account.project_id,
      client_email: account.client_email,
      private_key: account.private_key.replace(/\\n/g, "\n"),
    };
  } catch {
    return null;
  }
}

async function accessToken(account: ServiceAccount): Promise<string | null> {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.token;
  }

  const issuedAt = Math.floor(Date.now() / 1000);
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iss: account.client_email,
    scope: TOKEN_SCOPE,
    aud: GOOGLE_TOKEN_URL,
    iat: issuedAt,
    exp: issuedAt + 3600,
  })}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const assertion = `${unsigned}.${signer.sign(account.private_key, "base64url")}`;

  try {
    const response = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const payload = await response.json() as { access_token?: string; expires_in?: number };
    if (!payload.access_token) return null;
    cachedAccessToken = {
      token: payload.access_token,
      expiresAt: Date.now() + Math.min(payload.expires_in ?? 3600, 3600) * 1000,
    };
    return payload.access_token;
  } catch {
    return null;
  }
}

export async function registerAndroidPushDevice(input: {
  organizationId: string;
  userId: string;
  token: string;
}): Promise<void> {
  const tokenHash = createHash("sha256").update(input.token).digest("hex");
  const encrypted = encryptSecret(input.token);
  const now = new Date();
  await getDb()
    .insert(schema.pushDevice)
    .values({
      id: newId("pushDevice"),
      organizationId: input.organizationId,
      userId: input.userId,
      tokenHash,
      tokenCipher: encrypted.cipher,
      tokenIv: encrypted.iv,
      tokenTag: encrypted.tag,
      enabled: true,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .onDuplicateKeyUpdate({
      set: {
        organizationId: input.organizationId,
        userId: input.userId,
        tokenCipher: encrypted.cipher,
        tokenIv: encrypted.iv,
        tokenTag: encrypted.tag,
        enabled: true,
        lastSeenAt: now,
        updatedAt: now,
      },
    });
}

export async function notifyAndroidDevices(
  organizationId: string,
  notice: AndroidPushNotice
): Promise<void> {
  const account = configuredServiceAccount();
  if (!account) return;
  const token = await accessToken(account);
  if (!token) return;

  const db = getDb();
  const devices = await db
    .select({
      tokenHash: schema.pushDevice.tokenHash,
      tokenCipher: schema.pushDevice.tokenCipher,
      tokenIv: schema.pushDevice.tokenIv,
      tokenTag: schema.pushDevice.tokenTag,
    })
    .from(schema.pushDevice)
    .innerJoin(
      schema.member,
      and(
        eq(schema.member.organizationId, schema.pushDevice.organizationId),
        eq(schema.member.userId, schema.pushDevice.userId)
      )
    )
    .where(
      scoped(
        schema.pushDevice.organizationId,
        organizationId,
        eq(schema.pushDevice.enabled, true)
      )
    );

  await Promise.all(devices.map(async (device) => {
    let deviceToken: string;
    try {
      deviceToken = decryptSecret({
        cipher: device.tokenCipher,
        iv: device.tokenIv,
        tag: device.tokenTag,
      });
    } catch {
      return;
    }

    try {
      const response = await fetch(
        `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            message: {
              token: deviceToken,
              data: { kind: notice.kind },
              android: {
                priority: "high",
                ttl: "86400s",
                notification: { channel_id: notice.kind === "new_message" ? "crm_messages" : "crm_reminders" },
              },
            },
          }),
          signal: AbortSignal.timeout(10_000),
          cache: "no-store",
        }
      );
      if (response.ok) return;

      const errorPayload = await response.json().catch(() => null) as {
        error?: { details?: Array<{ errorCode?: string }> };
      } | null;
      const unregistered = errorPayload?.error?.details?.some(
        (detail) => detail.errorCode === "UNREGISTERED"
      );
      if (unregistered) {
        await db
          .update(schema.pushDevice)
          .set({ enabled: false, updatedAt: new Date() })
          .where(
            scoped(
              schema.pushDevice.organizationId,
              organizationId,
              eq(schema.pushDevice.tokenHash, device.tokenHash)
            )
          );
      }
    } catch {
      // Fallo push no debe retrasar ni revertir el mensaje/recordatorio WhatsApp.
    }
  }));
}
