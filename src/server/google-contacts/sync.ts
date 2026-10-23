import { createHash } from "node:crypto";
import {
  asc,
  eq,
  isNotNull,
  type InferSelectModel,
} from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { parseInternationalContactPhone } from "@/lib/phone-country";
import {
  googleContactCrmReference,
  googleContactLabel,
  type GoogleExportContact,
} from "@/server/contacts-google-export";
import {
  getGoogleContactsCredentials,
  markGoogleContactsError,
  markGoogleContactsSynced,
} from "@/server/google-contacts/credentials";
import {
  createGooglePeopleClient,
  GooglePeopleError,
  type GooglePeopleClient,
  type GooglePerson,
} from "@/server/google-contacts/people";

const BATCH_SIZE = 25;
const CRM_FIELD_PREFIX = "Strbx CRM · ";
const NOTES_MARKER = "--- Notas Strbx CRM ---";
const RETRY_MINUTES = [1, 5, 15, 60, 360] as const;

type ContactRow = InferSelectModel<typeof schema.contact>;
type SyncRow = InferSelectModel<typeof schema.googleContactsSync>;
type Projection = {
  contact: ContactRow;
  phone: string | null;
  label: string;
  hash: string;
};

export type SyncBatchResult = {
  queued: number;
  processed: number;
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  errors: number;
};

const runningOrganizations = new Set<string>();

function phoneOf(contact: ContactRow): string | null {
  const value =
    contact.phone?.trim() ||
    (contact.channel === "whatsapp" ? contact.waIdentity.trim() : "");
  return parseInternationalContactPhone(value)?.e164 ?? null;
}

function projectionFor(contact: ContactRow): Projection {
  const source: GoogleExportContact = {
    name: contact.name,
    phone: contact.phone,
    waIdentity: contact.waIdentity,
    channel: contact.channel,
    notes: contact.notes,
    clientNumber: contact.clientNumber,
    isReseller: contact.isReseller,
    resellerNumber: contact.resellerNumber,
    isGroup: contact.isGroup,
  };
  const phone = phoneOf(contact);
  const label = googleContactLabel(source);
  const hash = createHash("sha256")
    .update(
      JSON.stringify({
        label,
        phone,
        name: contact.name.trim(),
        notes: contact.notes ?? "",
        clientNumber: contact.clientNumber,
        isReseller: contact.isReseller,
        resellerNumber: contact.resellerNumber,
        channel: contact.channel,
      })
    )
    .digest("hex");
  return { contact, phone, label, hash };
}

function isRetryDue(row: SyncRow, now: Date): boolean {
  return row.status === "error" && (!row.retryAt || row.retryAt <= now);
}

async function saveSkipped(
  organizationId: string,
  projection: Projection,
  reason: string
): Promise<void> {
  const now = new Date();
  await getDb()
    .insert(schema.googleContactsSync)
    .values({
      id: newId("googleContactsSync"),
      organizationId,
      contactId: projection.contact.id,
      contentHash: projection.hash,
      status: "skipped",
      lastError: reason,
      retryAt: null,
      updatedAt: now,
    })
    .onDuplicateKeyUpdate({
      set: {
        contentHash: projection.hash,
        status: "skipped",
        lastError: reason,
        retryAt: null,
        updatedAt: now,
      },
    });
}

/** Detecta cambios por hash y los persiste sin hacer la llamada remota aquí. */
export async function enqueueGoogleContactsChanges(
  organizationId: string,
  options: { force?: boolean } = {}
): Promise<number> {
  const db = getDb();
  const contacts = await db
    .select()
    .from(schema.contact)
    .where(
      scoped(
        schema.contact.organizationId,
        organizationId,
        eq(schema.contact.isGroup, false)
      )
    );
  const existing = await db
    .select()
    .from(schema.googleContactsSync)
    .where(scoped(schema.googleContactsSync.organizationId, organizationId));
  const stateByContact = new Map(existing.map((row) => [row.contactId, row]));
  const projections = contacts.map(projectionFor);
  const phoneCount = new Map<string, number>();
  for (const item of projections) {
    if (item.phone) phoneCount.set(item.phone, (phoneCount.get(item.phone) ?? 0) + 1);
  }

  const now = new Date();
  let queued = 0;
  for (const item of projections) {
    const previous = stateByContact.get(item.contact.id);
    if (!item.phone) {
      const reason = "No tiene un teléfono internacional válido";
      if (previous?.status !== "skipped" || previous.contentHash !== item.hash || previous.lastError !== reason) {
        await saveSkipped(organizationId, item, reason);
      }
      continue;
    }
    if ((phoneCount.get(item.phone) ?? 0) > 1) {
      const reason = "Teléfono repetido en contactos del CRM";
      if (previous?.status !== "skipped" || previous.contentHash !== item.hash || previous.lastError !== reason) {
        await saveSkipped(organizationId, item, reason);
      }
      continue;
    }

    const resolvedPreviouslySkipped =
      previous?.status === "skipped" &&
      previous.lastError === "Teléfono repetido en contactos del CRM";
    const changed = !previous || previous.contentHash !== item.hash;
    const shouldQueue =
      changed ||
      previous?.status === "pending" ||
      (options.force === true && previous?.status !== "synced") ||
      resolvedPreviouslySkipped ||
      (previous ? isRetryDue(previous, now) : false);
    if (!shouldQueue) continue;

    await db
      .insert(schema.googleContactsSync)
      .values({
        id: newId("googleContactsSync"),
        organizationId,
        contactId: item.contact.id,
        contentHash: item.hash,
        status: "pending",
        lastError: null,
        retryAt: null,
        updatedAt: now,
      })
      .onDuplicateKeyUpdate({
        set: {
          contentHash: item.hash,
          status: "pending",
          lastError: null,
          retryAt: null,
          updatedAt: now,
        },
      });
    queued++;
  }
  return queued;
}

function phoneKey(value: string | undefined): string | null {
  if (!value) return null;
  const parsed = parseInternationalContactPhone(value);
  return parsed?.e164 ?? null;
}

function indexGooglePeople(people: GooglePerson[]): Map<string, GooglePerson[]> {
  const index = new Map<string, GooglePerson[]>();
  for (const person of people) {
    if (!person.resourceName) continue;
    for (const phone of person.phoneNumbers ?? []) {
      const key = phoneKey(phone.value);
      if (!key) continue;
      const matches = index.get(key) ?? [];
      matches.push(person);
      index.set(key, matches);
    }
  }
  return index;
}

function sourceEtag(person: GooglePerson): string | null {
  return person.metadata?.sources?.find((source) => source.type === "CONTACT")?.etag ?? null;
}

export function googleContactMetadataForUpdate(
  person: GooglePerson
): NonNullable<GooglePerson["metadata"]> {
  const source = person.metadata?.sources?.find(
    (entry) => entry.type === "CONTACT" && entry.id && entry.etag
  );
  if (!source?.id || !source.etag) {
    throw new GooglePeopleError(400, "contact_source_etag_missing");
  }
  // Google necesita el id para asociar el etag al origen CONTACT actualizado.
  // updateTime y los metadatos de perfil sí son campos de solo lectura.
  return { sources: [{ type: "CONTACT", id: source.id, etag: source.etag }] };
}

function managedBiography(existing: string, notes: string | null): string {
  const markerIndex = existing.indexOf(NOTES_MARKER);
  const preserved = (markerIndex >= 0 ? existing.slice(0, markerIndex) : existing).trimEnd();
  return [preserved, notes?.trim() ? `${NOTES_MARKER}\n${notes.trim()}` : ""]
    .filter(Boolean)
    .join("\n\n");
}

export function googleContactBiography(
  existing: string,
  notes: string | null
): NonNullable<GooglePerson["biographies"]>[number] | null {
  const value = managedBiography(existing, notes);
  return value ? { value, contentType: "TEXT_PLAIN" } : null;
}

export function googlePersonForCRM(
  existing: GooglePerson | null,
  projection: {
    contact: Pick<ContactRow, "clientNumber" | "isReseller" | "resellerNumber" | "channel" | "name" | "notes">;
    phone: string | null;
    label: string;
  }
): GooglePerson {
  const phone = projection.phone!;
  // `canonicalForm`, `formattedType` y `metadata` son campos de salida de
  // People API. Reenviarlos en updateContact puede hacer que Google rechace
  // cada actualización con INVALID_ARGUMENT.
  const currentPhones = (existing?.phoneNumbers ?? [])
    .filter((entry) => typeof entry.value === "string" && entry.value.trim())
    .map((entry) => ({
      value: entry.value!.trim(),
      ...(typeof entry.type === "string" && entry.type ? { type: entry.type } : {}),
    }));
  const hasPhone = currentPhones.some((entry) => phoneKey(entry.value) === phone);
  const phoneNumbers = hasPhone
    ? currentPhones
    : [...currentPhones, { value: phone, type: "mobile" }];

  const userDefined = (existing?.userDefined ?? []).filter(
    (field) =>
      typeof field.key === "string" &&
      field.key.trim().length > 0 &&
      typeof field.value === "string" &&
      field.value.trim().length > 0 &&
      !field.key.startsWith(CRM_FIELD_PREFIX)
  ).map(({ key, value }) => ({ key: key!, value: value! }));
  const fields = [
    [
      "Número",
      projection.contact.isReseller && projection.contact.resellerNumber !== null
        ? googleContactCrmReference(projection.contact)
        : projection.contact.clientNumber === null
          ? ""
          : String(projection.contact.clientNumber),
    ],
    ["Canal", projection.contact.channel],
    ["Nombre original", projection.contact.name.trim()],
  ] as const;
  userDefined.push(
    ...fields
      .filter(([, value]) => value.trim().length > 0)
      .map(([key, value]) => ({ key: `${CRM_FIELD_PREFIX}${key}`, value }))
  );

  const oldBiography = existing?.biographies?.[0]?.value ?? "";
  const biography = googleContactBiography(oldBiography, projection.contact.notes);
  return {
    ...(existing?.resourceName ? { resourceName: existing.resourceName } : {}),
    // Enviar solo campos editables: displayName/etag y metadatos de cada
    // campo son valores de salida que Google puede rechazar en una mutación.
    names: [{ givenName: projection.label }],
    phoneNumbers,
    biographies: biography ? [biography] : [],
    userDefined,
  };
}

function safeErrorMessage(error: unknown): string {
  if (!(error instanceof GooglePeopleError)) return "Fallo temporal de sincronización";
  if (error.status === 401 || error.status === 403) return "Google requiere reconectar la cuenta";
  if (error.status === 429) return "Límite temporal de Google; se reintentará";
  if (error.status === 0 || error.status >= 500) return "Google no respondió; se reintentará";
  return `Google rechazó la operación (${error.reason})`;
}

function retryDate(attempts: number, now: Date): Date {
  const minutes =
    RETRY_MINUTES[Math.min(Math.max(attempts - 1, 0), RETRY_MINUTES.length - 1)] ?? 360;
  return new Date(now.getTime() + minutes * 60_000);
}

async function setSkipped(row: SyncRow, reason: string): Promise<void> {
  await getDb()
    .update(schema.googleContactsSync)
    .set({ status: "skipped", lastError: reason, retryAt: null, updatedAt: new Date() })
    .where(scoped(schema.googleContactsSync.organizationId, row.organizationId, eq(schema.googleContactsSync.id, row.id)));
}

async function setError(row: SyncRow, error: unknown): Promise<void> {
  const now = new Date();
  const attempts = row.attempts + 1;
  await getDb()
    .update(schema.googleContactsSync)
    .set({
      status: "error",
      lastError: safeErrorMessage(error),
      attempts,
      retryAt: retryDate(attempts, now),
      updatedAt: now,
    })
    .where(scoped(schema.googleContactsSync.organizationId, row.organizationId, eq(schema.googleContactsSync.id, row.id)));
}

async function setSynced(
  row: SyncRow,
  person: GooglePerson,
  projection: Projection
): Promise<void> {
  const now = new Date();
  await getDb()
    .update(schema.googleContactsSync)
    .set({
      googleResourceName: person.resourceName!,
      googleEtag: sourceEtag(person),
      contentHash: projection.hash,
      status: "synced",
      lastError: null,
      attempts: 0,
      retryAt: null,
      updatedAt: now,
    })
    .where(scoped(schema.googleContactsSync.organizationId, row.organizationId, eq(schema.googleContactsSync.id, row.id)));
}

async function listPending(organizationId: string, limit: number) {
  return getDb()
    .select({ state: schema.googleContactsSync, contact: schema.contact })
    .from(schema.googleContactsSync)
    .innerJoin(schema.contact, eq(schema.contact.id, schema.googleContactsSync.contactId))
    .where(
      scoped(
        schema.googleContactsSync.organizationId,
        organizationId,
        eq(schema.contact.organizationId, organizationId),
        eq(schema.contact.isGroup, false),
        eq(schema.googleContactsSync.status, "pending")
      )
    )
    .orderBy(asc(schema.googleContactsSync.updatedAt))
    .limit(limit);
}

async function exactGoogleMatch(
  client: GooglePeopleClient,
  projection: Projection,
  mappedResourceNames: Map<string, string>,
  listCache: { index: Map<string, GooglePerson[]> | null }
): Promise<{ person: GooglePerson | null; ambiguous?: string }> {
  if (!projection.phone) return { person: null, ambiguous: "No tiene un teléfono internacional válido" };
  if (!listCache.index) listCache.index = indexGooglePeople(await client.listContacts());
  const candidates = listCache.index.get(projection.phone) ?? [];
  const available = candidates.filter((person) => {
    const owner = person.resourceName ? mappedResourceNames.get(person.resourceName) : null;
    return !owner || owner === projection.contact.id;
  });
  if (available.length > 1) {
    return { person: null, ambiguous: "Hay varios contactos Google con el mismo teléfono" };
  }
  if (available.length === 0 && candidates.length > 0) {
    return { person: null, ambiguous: "El contacto Google ya está vinculado a otro contacto CRM" };
  }
  return { person: available[0] ?? null };
}

export async function processGoogleContactsBatch(
  organizationId: string,
  limit = BATCH_SIZE
): Promise<Omit<SyncBatchResult, "queued">> {
  const zero = { processed: 0, created: 0, updated: 0, unchanged: 0, skipped: 0, errors: 0 };
  if (runningOrganizations.has(organizationId)) return zero;
  runningOrganizations.add(organizationId);
  try {
    const credentials = await getGoogleContactsCredentials(organizationId);
    if (!credentials || credentials.status !== "connected") return zero;
    const pending = await listPending(organizationId, limit);
    if (pending.length === 0) return zero;
    const client = await createGooglePeopleClient(organizationId);
    if (!client) return zero;

    const mappedRows = await getDb()
      .select({ contactId: schema.googleContactsSync.contactId, resourceName: schema.googleContactsSync.googleResourceName })
      .from(schema.googleContactsSync)
      .where(
        scoped(
          schema.googleContactsSync.organizationId,
          organizationId,
          isNotNull(schema.googleContactsSync.googleResourceName)
        )
      );
    const mappedResourceNames = new Map(
      mappedRows.flatMap((row) => row.resourceName ? [[row.resourceName, row.contactId] as const] : [])
    );
    const listCache: { index: Map<string, GooglePerson[]> | null } = { index: null };
    const result = { ...zero };
    let credentialFailed = false;

    for (const { state, contact } of pending) {
      result.processed++;
      const projection = projectionFor(contact);
      if (!projection.phone) {
        await setSkipped(state, "No tiene un teléfono internacional válido");
        result.skipped++;
        continue;
      }

      try {
        let current: GooglePerson | null = null;
        if (state.googleResourceName) {
          try {
            current = await client.getContact(state.googleResourceName);
          } catch (error) {
            if (!(error instanceof GooglePeopleError) || error.status !== 404) throw error;
            await getDb()
              .update(schema.googleContactsSync)
              .set({ googleResourceName: null, googleEtag: null, updatedAt: new Date() })
              .where(scoped(schema.googleContactsSync.organizationId, organizationId, eq(schema.googleContactsSync.id, state.id)));
            mappedResourceNames.delete(state.googleResourceName);
            listCache.index = null;
          }
        }

        if (!current) {
          const match = await exactGoogleMatch(client, projection, mappedResourceNames, listCache);
          if (match.ambiguous) {
            await setSkipped(state, match.ambiguous);
            result.skipped++;
            continue;
          }
          current = match.person;
        }

        if (!current) {
          const created = await client.createContact(googlePersonForCRM(null, projection));
          if (!created.resourceName) throw new GooglePeopleError(502, "resource_missing");
          await setSynced(state, created, projection);
          mappedResourceNames.set(created.resourceName, contact.id);
          if (listCache.index && projection.phone) {
            const matches = listCache.index.get(projection.phone) ?? [];
            listCache.index.set(projection.phone, [...matches, created]);
          }
          result.created++;
          continue;
        }

        if (!current.resourceName) throw new GooglePeopleError(502, "resource_missing");
        const currentResourceName = current.resourceName;
        if (!sourceEtag(current)) {
          current = await client.getContact(currentResourceName);
        }
        const withEtag = {
          ...googlePersonForCRM(current, projection),
          metadata: googleContactMetadataForUpdate(current),
        };
        let updated: GooglePerson;
        try {
          updated = await client.updateContact(withEtag);
        } catch (error) {
          if (
            !(error instanceof GooglePeopleError) ||
            error.status !== 400 ||
            !error.reason.includes("precondition")
          ) {
            throw error;
          }
          const fresh = await client.getContact(currentResourceName);
          updated = await client.updateContact({
            ...googlePersonForCRM(fresh, projection),
            metadata: googleContactMetadataForUpdate(fresh),
          });
        }
        if (!updated.resourceName) updated.resourceName = currentResourceName;
        await setSynced(state, updated, projection);
        mappedResourceNames.set(updated.resourceName ?? currentResourceName, contact.id);
        result.updated++;
      } catch (error) {
        await setError(state, error);
        result.errors++;
        if (error instanceof GooglePeopleError && (error.status === 401 || error.status === 403)) {
          await markGoogleContactsError(organizationId);
          credentialFailed = true;
          break;
        }
      }
    }
    if (result.processed > 0 && !credentialFailed) {
      await markGoogleContactsSynced(organizationId, new Date());
    }
    return result;
  } finally {
    runningOrganizations.delete(organizationId);
  }
}

export async function startGoogleContactsSync(
  organizationId: string
): Promise<SyncBatchResult> {
  const queued = await enqueueGoogleContactsChanges(organizationId, { force: true });
  const processed = await processGoogleContactsBatch(organizationId);
  return { queued, ...processed };
}

export async function googleContactsSyncSummary(organizationId: string) {
  const rows = await getDb()
    .select({ status: schema.googleContactsSync.status, lastError: schema.googleContactsSync.lastError })
    .from(schema.googleContactsSync)
    .where(scoped(schema.googleContactsSync.organizationId, organizationId));
  const counts = { pending: 0, synced: 0, skipped: 0, error: 0 };
  let latestError: string | null = null;
  for (const row of rows) {
    counts[row.status]++;
    if (row.status === "error" && row.lastError) latestError = row.lastError;
  }
  return { ...counts, total: rows.length, latestError };
}

export async function reconcileConnectedGoogleContacts(): Promise<void> {
  const connections = await getDb()
    .select({ organizationId: schema.googleContactsCredentials.organizationId })
    .from(schema.googleContactsCredentials)
    .where(eq(schema.googleContactsCredentials.status, "connected"));
  for (const connection of connections) {
    try {
      await enqueueGoogleContactsChanges(connection.organizationId);
      await processGoogleContactsBatch(connection.organizationId, BATCH_SIZE);
    } catch (error) {
      // El worker no debe detener el CRM ni evitar que otra organización sincronice.
      console.error(
        "[google-contacts] tanda fallida:",
        error instanceof GooglePeopleError ? error.reason : "fallo interno"
      );
    }
  }
}
