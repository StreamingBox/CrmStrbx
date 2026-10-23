import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import {
  consumeOAuthAttempt,
  createOAuthAttempt,
  saveGoogleContactsCredentials,
  type OAuthAttempt,
} from "@/server/google-contacts/credentials";

export const GOOGLE_CONTACTS_SCOPE = "https://www.googleapis.com/auth/contacts";
const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_SCHEMA = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
});
const USER_INFO_SCHEMA = z.object({ email: z.string().email() });

export class GoogleContactsOAuthError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "GoogleContactsOAuthError";
  }
}

export function googleContactsRedirectUri(): string {
  const base = new URL(getEnv().APP_BASE_URL);
  if (process.env.NODE_ENV === "production" && base.protocol !== "https:") {
    throw new GoogleContactsOAuthError("https_required");
  }
  return new URL("/api/google-contacts/callback", base).toString();
}

export async function startGoogleContactsOAuth(input: {
  organizationId: string;
  userId: string;
  clientId: string;
  clientSecret: string;
}): Promise<{ authorizationUrl: string; redirectUri: string }> {
  const state = randomBytes(32).toString("base64url");
  const stateHash = createHash("sha256").update(state).digest("hex");
  const redirectUri = googleContactsRedirectUri();
  await createOAuthAttempt({
    ...input,
    stateHash,
    expiresAt: new Date(Date.now() + 10 * 60_000),
  });

  const url = new URL(AUTH_ENDPOINT);
  url.search = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: `openid email ${GOOGLE_CONTACTS_SCOPE}`,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  }).toString();
  return { authorizationUrl: url.toString(), redirectUri };
}

export async function finishGoogleContactsOAuth(input: {
  state: string;
  code: string;
  organizationId: string;
  userId: string;
}): Promise<string> {
  const stateHash = createHash("sha256").update(input.state).digest("hex");
  const attempt = await consumeOAuthAttempt({
    stateHash,
    organizationId: input.organizationId,
    userId: input.userId,
  });
  if (!attempt) throw new GoogleContactsOAuthError("invalid_state");
  return exchangeAndSave(input.code, attempt);
}

export async function discardGoogleContactsOAuth(input: {
  state: string;
  organizationId: string;
  userId: string;
}): Promise<boolean> {
  const stateHash = createHash("sha256").update(input.state).digest("hex");
  return Boolean(
    await consumeOAuthAttempt({
      stateHash,
      organizationId: input.organizationId,
      userId: input.userId,
    })
  );
}

async function exchangeAndSave(code: string, attempt: OAuthAttempt): Promise<string> {
  const env = getEnv();
  const tokenUrl = `${env.GOOGLE_OAUTH_BASE_URL.replace(/\/+$/, "")}/token`;
  let response: Response;
  try {
    response = await fetch(tokenUrl, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: attempt.clientId,
        client_secret: attempt.clientSecret,
        redirect_uri: googleContactsRedirectUri(),
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new GoogleContactsOAuthError("token_exchange_unavailable");
  }
  if (!response.ok) throw new GoogleContactsOAuthError("token_exchange_rejected");
  const token = TOKEN_SCHEMA.safeParse(await response.json().catch(() => null));
  if (!token.success) throw new GoogleContactsOAuthError("invalid_token_response");
  if (token.data.scope && !token.data.scope.split(/\s+/).includes(GOOGLE_CONTACTS_SCOPE)) {
    throw new GoogleContactsOAuthError("contacts_scope_not_granted");
  }
  if (!token.data.refresh_token) {
    throw new GoogleContactsOAuthError("refresh_token_missing");
  }

  let infoResponse: Response;
  try {
    infoResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${token.data.access_token}` },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new GoogleContactsOAuthError("account_lookup_unavailable");
  }
  if (!infoResponse.ok) throw new GoogleContactsOAuthError("account_lookup_rejected");
  const info = USER_INFO_SCHEMA.safeParse(await infoResponse.json().catch(() => null));
  if (!info.success) throw new GoogleContactsOAuthError("account_email_missing");

  await saveGoogleContactsCredentials({
    organizationId: attempt.organizationId,
    clientId: attempt.clientId,
    clientSecret: attempt.clientSecret,
    refreshToken: token.data.refresh_token,
    accountEmail: info.data.email,
  });
  return info.data.email;
}
