import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { getEnv } from "@/lib/env";
import { googleContactsEnabled } from "@/server/google-contacts/flag";
import {
  discardGoogleContactsOAuth,
  finishGoogleContactsOAuth,
} from "@/server/google-contacts/oauth";

export const dynamic = "force-dynamic";

function redirectToContacts(result: string): Response {
  const url = new URL("/contacts", getEnv().APP_BASE_URL);
  url.searchParams.set("googleContacts", result);
  return Response.redirect(url, 303);
}

export async function GET(request: Request): Promise<Response> {
  if (!googleContactsEnabled()) return Response.json({ error: "feature_disabled" }, { status: 404 });
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  const googleError = url.searchParams.get("error");
  const session = await getSessionOrNull();
  if (!session || !canConfigure(session.role)) {
    const login = new URL("/login", getEnv().APP_BASE_URL);
    login.searchParams.set("next", "/contacts");
    return Response.redirect(login, 303);
  }
  if (!state) return redirectToContacts("error");
  if (googleError) {
    await discardGoogleContactsOAuth({
      state,
      organizationId: session.organizationId,
      userId: session.userId,
    }).catch(() => false);
    return redirectToContacts("denied");
  }
  if (!code) return redirectToContacts("error");
  try {
    await finishGoogleContactsOAuth({
      state,
      code,
      organizationId: session.organizationId,
      userId: session.userId,
    });
    return redirectToContacts("connected");
  } catch {
    return redirectToContacts("error");
  }
}
