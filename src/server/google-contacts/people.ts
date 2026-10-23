import { z } from "zod";
import { getEnv } from "@/lib/env";
import {
  getGoogleContactsCredentials,
  markGoogleContactsError,
  type GoogleContactsCredentials,
} from "@/server/google-contacts/credentials";

const API_VERSION = "/v1";
const PERSON_FIELDS = "metadata,names,phoneNumbers,biographies,userDefined";
const TOKEN_SCHEMA = z.object({ access_token: z.string().min(1) });

function peopleResourcePath(resourceName: string): string {
  const id = resourceName.startsWith("people/")
    ? resourceName.slice("people/".length)
    : "";
  if (!id || id.includes("/")) throw new GooglePeopleError(400, "resource_invalid");
  return `/people/${encodeURIComponent(id)}`;
}

export type GooglePhone = { value?: string; [key: string]: unknown };
export type GooglePerson = {
  resourceName?: string;
  etag?: string;
  metadata?: {
    sources?: { type?: string; etag?: string; id?: string; [key: string]: unknown }[];
    [key: string]: unknown;
  };
  names?: { givenName?: string; displayName?: string; [key: string]: unknown }[];
  phoneNumbers?: GooglePhone[];
  biographies?: { value?: string; contentType?: "TEXT_PLAIN" | "TEXT_HTML"; [key: string]: unknown }[];
  userDefined?: { key?: string; value?: string; [key: string]: unknown }[];
};

export class GooglePeopleError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string
  ) {
    super(`people_api_${status}_${reason}`);
    this.name = "GooglePeopleError";
  }
}

export class GooglePeopleClient {
  private readonly baseUrl: string;

  constructor(
    private readonly accessToken: string,
    private readonly fetcher: typeof fetch = fetch,
    baseUrl = "https://people.googleapis.com"
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  async listContacts(): Promise<GooglePerson[]> {
    const people: GooglePerson[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        personFields: PERSON_FIELDS,
        pageSize: "1000",
        // La documentación usa sources[] para indicar una lista; el nombre
        // real del parámetro HTTP es sources (sin corchetes).
        sources: "READ_SOURCE_TYPE_CONTACT",
      });
      if (pageToken) params.set("pageToken", pageToken);
      const data = await this.request<{ connections?: GooglePerson[]; nextPageToken?: string }>(
        `/people/me/connections?${params}`
      );
      people.push(...(data.connections ?? []));
      pageToken = data.nextPageToken;
      // Límite de seguridad ante una respuesta de paginación malformada.
      if (people.length > 100_000) throw new GooglePeopleError(502, "too_many_contacts");
    } while (pageToken);
    return people;
  }

  getContact(resourceName: string): Promise<GooglePerson> {
    const params = new URLSearchParams({ personFields: PERSON_FIELDS });
    return this.request<GooglePerson>(`${peopleResourcePath(resourceName)}?${params}`);
  }

  createContact(person: GooglePerson): Promise<GooglePerson> {
    const params = new URLSearchParams({ personFields: PERSON_FIELDS });
    return this.request<GooglePerson>(`/people:createContact?${params}`, {
      method: "POST",
      body: JSON.stringify(person),
    });
  }

  updateContact(person: GooglePerson): Promise<GooglePerson> {
    if (!person.resourceName) throw new GooglePeopleError(400, "resource_missing");
    const resourcePath = peopleResourcePath(person.resourceName);
    const params = new URLSearchParams({
      updatePersonFields: "names,phoneNumbers,biographies,userDefined",
      personFields: PERSON_FIELDS,
    });
    return this.request<GooglePerson>(
      `${resourcePath}:updateContact?${params}`,
      { method: "PATCH", body: JSON.stringify(person) }
    );
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      response = await this.fetcher(`${this.baseUrl}${API_VERSION}${path}`, {
        ...init,
        headers: {
          authorization: `Bearer ${this.accessToken}`,
          ...(init.body ? { "content-type": "application/json" } : {}),
          ...init.headers,
        },
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new GooglePeopleError(0, "network_unavailable");
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      const reason =
        typeof body?.error?.status === "string"
          ? body.error.status.toLowerCase()
          : typeof body?.error?.errors?.[0]?.reason === "string"
            ? body.error.errors[0].reason.toLowerCase()
            : "request_rejected";
      // Keep only Google's field path for INVALID_ARGUMENT diagnostics. Its
      // descriptions/messages may contain contact values, so never persist them.
      const details: unknown[] = Array.isArray(body?.error?.details)
        ? body.error.details
        : [];
      const fieldPath = details
        .flatMap((detail: unknown) => {
          if (!detail || typeof detail !== "object") return [];
          const fieldViolations = (detail as { fieldViolations?: unknown }).fieldViolations;
          return Array.isArray(fieldViolations) ? fieldViolations : [];
        })
        .map((violation: unknown) => {
          if (!violation || typeof violation !== "object") return undefined;
          return (violation as { field?: unknown }).field;
        })
        .find(
          (field: unknown): field is string =>
            typeof field === "string" && /^[A-Za-z0-9_.\[\]-]{1,120}$/.test(field)
        );
      const safeReason =
        reason === "invalid_argument" && fieldPath
          ? `${reason}:${fieldPath}`
          : reason;
      throw new GooglePeopleError(response.status, safeReason.slice(0, 160));
    }
    return (await response.json()) as T;
  }
}

async function refreshAccessToken(credentials: GoogleContactsCredentials): Promise<string> {
  const env = getEnv();
  let response: Response;
  try {
    response = await fetch(
      `${env.GOOGLE_OAUTH_BASE_URL.replace(/\/+$/, "")}/token`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: credentials.clientId,
          client_secret: credentials.clientSecret,
          refresh_token: credentials.refreshToken,
          grant_type: "refresh_token",
        }),
        signal: AbortSignal.timeout(15_000),
      }
    );
  } catch {
    throw new GooglePeopleError(0, "token_network_unavailable");
  }
  if (!response.ok) {
    if (response.status === 400 || response.status === 401) {
      await markGoogleContactsError(credentials.organizationId);
    }
    throw new GooglePeopleError(response.status, "token_refresh_rejected");
  }
  const token = TOKEN_SCHEMA.safeParse(await response.json().catch(() => null));
  if (!token.success) throw new GooglePeopleError(502, "invalid_token_response");
  return token.data.access_token;
}

export async function createGooglePeopleClient(
  organizationId: string
): Promise<GooglePeopleClient | null> {
  const credentials = await getGoogleContactsCredentials(organizationId);
  if (!credentials || credentials.status !== "connected") return null;
  const token = await refreshAccessToken(credentials);
  return new GooglePeopleClient(token);
}
