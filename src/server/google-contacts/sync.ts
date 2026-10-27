import { createHash } from "node:crypto";
import {
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type InferSelectModel,
} from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { parseInternationalContactPhone } from "@/lib/phone-country";
import {
  assignContactNumberAfterGoogleSync,
  releaseContactNumberAfterGoogleFailure,
} from "@/server/contact-number";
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
const GOOGLE_WRITE_INTERVAL_MS = 1_250;
const ACTIVE_SYNC_POLL_MS = 15_000;
const IDLE_SYNC_POLL_MS = 60 * 60 * 1_000;
const CRM_FIELD_PREFIX = "Strbx CRM · ";
const NOTES_MARKER = "--- Notas Strbx CRM ---";
const PERSONAL_EXCLUSION_REASON = "Excluido manualmente (personal)";
const PERSONAL_EXCLUSION_RESTORED_REASON =
  "Excluido manualmente (personal); nombre original restaurado";
const RETRY_MINUTES = [1, 5, 15, 60, 360] as const;
const PERSONAL_RESTORATION_BATCH_SIZE = 10;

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

type SyncPollState = { status: SyncRow["status"]; retryAt: Date | null };

/** Calcula cuándo volver a revisar: pronto si hay cola, al retryAt si hay errores, por hora si está al día. */
export function googleContactsNextPollDelay(
  rows: readonly SyncPollState[],
  now = Date.now()
): number {
  if (rows.some((row) => row.status === "pending")) return ACTIVE_SYNC_POLL_MS;

  const retryTimes = rows
    .filter((row) => row.status === "error")
    .map((row) => row.retryAt?.getTime() ?? now);
  if (retryTimes.length === 0) return IDLE_SYNC_POLL_MS;

  const earliestRetryAt = Math.min(...retryTimes);
  return Math.min(
    IDLE_SYNC_POLL_MS,
    Math.max(1_000, earliestRetryAt - now)
  );
}

async function googleContactsOrganizationPollDelay(
  organizationId: string
): Promise<number> {
  const restorationRows = await getDb()
    .select({ retryAt: schema.googleContactsSync.retryAt })
    .from(schema.googleContactsSync)
    .innerJoin(schema.contact, eq(schema.contact.id, schema.googleContactsSync.contactId))
    .where(
      scoped(
        schema.googleContactsSync.organizationId,
        organizationId,
        eq(schema.contact.organizationId, organizationId),
        eq(schema.contact.excludeFromGoogleSync, true),
        eq(schema.googleContactsSync.status, "skipped"),
        eq(schema.googleContactsSync.lastError, PERSONAL_EXCLUSION_REASON),
        isNotNull(schema.googleContactsSync.googleResourceName)
      )
    )
    .limit(100);
  if (restorationRows.length > 0) {
    const earliestRetryAt = Math.min(
      ...restorationRows.map((row) => row.retryAt?.getTime() ?? Date.now())
    );
    return Math.min(
      IDLE_SYNC_POLL_MS,
      Math.max(ACTIVE_SYNC_POLL_MS, earliestRetryAt - Date.now())
    );
  }

  const rows = await getDb()
    .select({ status: schema.googleContactsSync.status, retryAt: schema.googleContactsSync.retryAt })
    .from(schema.googleContactsSync)
    .where(scoped(schema.googleContactsSync.organizationId, organizationId));
  return googleContactsNextPollDelay(rows);
}

const runningOrganizations = new Set<string>();
const inFlightContactSync = new Set<string>();
const scheduledPersonalGoogleRestorations = new Set<string>();
const lastGoogleWriteAt = new Map<string, number>();

function contactSyncKey(organizationId: string, contactId: string): string {
  return `${organizationId}:${contactId}`;
}

async function waitForContactSync(organizationId: string, contactId: string): Promise<boolean> {
  const key = contactSyncKey(organizationId, contactId);
  const deadline = Date.now() + 45_000;
  while (inFlightContactSync.has(key) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return !inFlightContactSync.has(key);
}

async function waitForGoogleWrite(organizationId: string): Promise<void> {
  const previous = lastGoogleWriteAt.get(organizationId);
  if (previous !== undefined) {
    const waitMs = previous + GOOGLE_WRITE_INTERVAL_MS - Date.now();
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  lastGoogleWriteAt.set(organizationId, Date.now());
}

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

export async function releaseNumbersForUnmigratedContacts(organizationId: string): Promise<void> {
  const [contacts, states] = await Promise.all([
    getDb().select().from(schema.contact).where(scoped(schema.contact.organizationId, organizationId)),
    getDb().select().from(schema.googleContactsSync).where(scoped(schema.googleContactsSync.organizationId, organizationId)),
  ]);
  const stateByContact = new Map(states.map((row) => [row.contactId, row]));
  for (const contact of contacts) {
    if (contact.clientNumber === null && contact.resellerNumber === null) continue;
    const state = stateByContact.get(contact.id);
    const alreadyMigrated =
      !contact.isGroup &&
      !contact.excludeFromGoogleSync &&
      state?.status === "synced" &&
      Boolean(state.googleResourceName) &&
      state.contentHash === projectionFor(contact).hash;
    if (!alreadyMigrated) {
      await releaseContactNumberAfterGoogleFailure(organizationId, contact.id);
    }
  }
}

/** Recompacta solo los contactos que están sincronizados con su contenido actual. */
async function compactSuccessfulContactNumbers(organizationId: string): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const [organization] = await tx
      .select({ lastContactNumber: schema.organization.lastContactNumber })
      .from(schema.organization)
      .where(eq(schema.organization.id, organizationId))
      .for("update")
      .limit(1);
    if (!organization) return false;

    const contacts = await tx
      .select()
      .from(schema.contact)
      .where(scoped(schema.contact.organizationId, organizationId));
    const states = await tx
      .select()
      .from(schema.googleContactsSync)
      .where(scoped(schema.googleContactsSync.organizationId, organizationId));
    const stateByContact = new Map(states.map((row) => [row.contactId, row]));
    const migrated = contacts.filter((contact) => {
      const state = stateByContact.get(contact.id);
      return (
        !contact.isGroup &&
        !contact.excludeFromGoogleSync &&
        state?.status === "synced" &&
        Boolean(state.googleResourceName) &&
        state.contentHash === projectionFor(contact).hash
      );
    });
    const byOldNumber = (field: "clientNumber" | "resellerNumber") =>
      (left: ContactRow, right: ContactRow) =>
        (left[field] ?? Number.MAX_SAFE_INTEGER) -
          (right[field] ?? Number.MAX_SAFE_INTEGER) ||
        left.createdAt.getTime() - right.createdAt.getTime() ||
        left.id.localeCompare(right.id);
    const clients = migrated.filter((contact) => !contact.isReseller).sort(byOldNumber("clientNumber"));
    const resellers = migrated.filter((contact) => contact.isReseller).sort(byOldNumber("resellerNumber"));
    const desiredById = new Map<string, { clientNumber: number | null; resellerNumber: number | null }>();
    clients.forEach((contact, index) => desiredById.set(contact.id, { clientNumber: index + 1, resellerNumber: null }));
    resellers.forEach((contact, index) => desiredById.set(contact.id, { clientNumber: null, resellerNumber: index + 1 }));
    const assignmentsChanged = contacts.some((contact) => {
      const desired = desiredById.get(contact.id) ?? { clientNumber: null, resellerNumber: null };
      return contact.clientNumber !== desired.clientNumber || contact.resellerNumber !== desired.resellerNumber;
    });
    const recycledRows = await tx
      .select({ id: schema.recycledContactNumber.id })
      .from(schema.recycledContactNumber)
      .where(scoped(schema.recycledContactNumber.organizationId, organizationId));
    const changed =
      assignmentsChanged ||
      organization.lastContactNumber !== clients.length ||
      recycledRows.length > 0;
    if (!changed) return false;

    const now = new Date();
    if (contacts.some((contact) => contact.clientNumber !== null || contact.resellerNumber !== null)) {
      await tx
        .update(schema.contact)
        .set({ clientNumber: null, resellerNumber: null, updatedAt: now })
        .where(
          scoped(
            schema.contact.organizationId,
            organizationId,
            or(isNotNull(schema.contact.clientNumber), isNotNull(schema.contact.resellerNumber))
          )
        );
    }
    if (clients.length > 0) {
      const assignments = sql.join(
        clients.map((contact, index) => sql`WHEN ${contact.id} THEN ${index + 1}`),
        sql` `
      );
      await tx
        .update(schema.contact)
        .set({
          clientNumber: sql<number>`CASE ${schema.contact.id} ${assignments} ELSE NULL END`,
          resellerNumber: null,
          updatedAt: now,
        })
        .where(
          scoped(
            schema.contact.organizationId,
            organizationId,
            inArray(schema.contact.id, clients.map((contact) => contact.id))
          )
        );
    }
    if (resellers.length > 0) {
      const assignments = sql.join(
        resellers.map((contact, index) => sql`WHEN ${contact.id} THEN ${index + 1}`),
        sql` `
      );
      await tx
        .update(schema.contact)
        .set({
          clientNumber: null,
          resellerNumber: sql<number>`CASE ${schema.contact.id} ${assignments} ELSE NULL END`,
          updatedAt: now,
        })
        .where(
          scoped(
            schema.contact.organizationId,
            organizationId,
            inArray(schema.contact.id, resellers.map((contact) => contact.id))
          )
        );
    }
    await tx
      .delete(schema.recycledContactNumber)
      .where(scoped(schema.recycledContactNumber.organizationId, organizationId));
    await tx
      .update(schema.organization)
      .set({ lastContactNumber: clients.length })
      .where(eq(schema.organization.id, organizationId));
    return true;
  });
}

async function saveSkipped(
  organizationId: string,
  projection: Projection,
  reason: string
): Promise<void> {
  const contact = await releaseContactNumberAfterGoogleFailure(
    organizationId,
    projection.contact.id
  );
  const currentProjection = contact ? projectionFor(contact) : projection;
  const now = new Date();
  await getDb()
    .insert(schema.googleContactsSync)
    .values({
      id: newId("googleContactsSync"),
      organizationId,
      contactId: projection.contact.id,
      contentHash: currentProjection.hash,
      status: "skipped",
      lastError: reason,
      retryAt: null,
      updatedAt: now,
    })
    .onDuplicateKeyUpdate({
      set: {
        contentHash: currentProjection.hash,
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
    if (item.contact.excludeFromGoogleSync) {
      if (
        previous?.status !== "skipped" ||
        previous.contentHash !== item.hash ||
        (previous.lastError !== PERSONAL_EXCLUSION_REASON &&
          previous.lastError !== PERSONAL_EXCLUSION_RESTORED_REASON)
      ) {
        await saveSkipped(organizationId, item, PERSONAL_EXCLUSION_REASON);
      }
      continue;
    }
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

async function updateGoogleContact(
  organizationId: string,
  client: GooglePeopleClient,
  person: GooglePerson,
  projection: Projection
): Promise<GooglePerson> {
  if (!person.resourceName) throw new GooglePeopleError(502, "resource_missing");
  const resourceName = person.resourceName;
  let current = sourceEtag(person) ? person : await client.getContact(resourceName);
  try {
    await waitForGoogleWrite(organizationId);
    const updated = await client.updateContact({
      ...googlePersonForCRM(current, projection),
      metadata: googleContactMetadataForUpdate(current),
    });
    if (!updated.resourceName) updated.resourceName = resourceName;
    return updated;
  } catch (error) {
    if (
      !(error instanceof GooglePeopleError) ||
      error.status !== 400 ||
      !error.reason.includes("precondition")
    ) {
      throw error;
    }
    current = await client.getContact(resourceName);
    await waitForGoogleWrite(organizationId);
    const updated = await client.updateContact({
      ...googlePersonForCRM(current, projection),
      metadata: googleContactMetadataForUpdate(current),
    });
    if (!updated.resourceName) updated.resourceName = resourceName;
    return updated;
  }
}

async function restorePersonalGoogleContact(
  organizationId: string,
  contact: ContactRow,
  state: SyncRow | undefined
): Promise<"not_needed" | "restored" | "failed"> {
  if (!state?.googleResourceName) return "not_needed";
  try {
    const client = await createGooglePeopleClient(organizationId);
    if (!client) return "failed";
    const current = await client.getContact(state.googleResourceName);
    const originalName =
      current.userDefined?.find(
        (field) => field.key === `${CRM_FIELD_PREFIX}Nombre original`
      )?.value?.trim() || contact.name.trim();
    if (!originalName) return "failed";

    const phoneNumbers = (current.phoneNumbers ?? [])
      .filter((entry) => typeof entry.value === "string" && entry.value.trim())
      .map((entry) => ({
        value: entry.value!.trim(),
        ...(typeof entry.type === "string" && entry.type
          ? { type: entry.type }
          : {}),
      }));
    const userDefined = (current.userDefined ?? [])
      .filter(
        (field) =>
          typeof field.key === "string" &&
          field.key.trim().length > 0 &&
          typeof field.value === "string" &&
          field.value.trim().length > 0 &&
          !field.key.startsWith(CRM_FIELD_PREFIX)
      )
      .map(({ key, value }) => ({ key: key!, value: value! }));
    const oldBiography = current.biographies?.[0]?.value ?? "";
    const biography = googleContactBiography(oldBiography, null);

    await waitForGoogleWrite(organizationId);
    const restored = await client.updateContact({
      resourceName: state.googleResourceName,
      metadata: googleContactMetadataForUpdate(current),
      names: [{ givenName: originalName }],
      phoneNumbers,
      biographies: biography ? [biography] : [],
      userDefined,
    });
    await getDb()
      .update(schema.googleContactsSync)
      .set({
        googleEtag: sourceEtag(restored) ?? sourceEtag(current),
        lastError: PERSONAL_EXCLUSION_RESTORED_REASON,
        attempts: 0,
        retryAt: null,
        updatedAt: new Date(),
      })
      .where(
        scoped(
          schema.googleContactsSync.organizationId,
          organizationId,
          eq(schema.googleContactsSync.id, state.id)
        )
      );
    return "restored";
  } catch (error) {
    if (state) {
      const now = new Date();
      if (error instanceof GooglePeopleError && error.status === 404) {
        await getDb()
          .update(schema.googleContactsSync)
          .set({
            googleResourceName: null,
            googleEtag: null,
            lastError: PERSONAL_EXCLUSION_RESTORED_REASON,
            attempts: 0,
            retryAt: null,
            updatedAt: now,
          })
          .where(
            scoped(
              schema.googleContactsSync.organizationId,
              organizationId,
              eq(schema.googleContactsSync.id, state.id)
            )
          );
        return "restored";
      }
      const attempts = state.attempts + 1;
      await getDb()
        .update(schema.googleContactsSync)
        .set({
          lastError: PERSONAL_EXCLUSION_REASON,
          attempts,
          retryAt: retryDate(attempts, now),
          updatedAt: now,
        })
        .where(
          scoped(
            schema.googleContactsSync.organizationId,
            organizationId,
            eq(schema.googleContactsSync.id, state.id)
          )
        )
        .catch(() => {});
    }
    console.error(
      "[google-contacts] no se pudo restaurar el nombre personal:",
      error instanceof GooglePeopleError ? error.reason : "fallo interno"
    );
    return "failed";
  }
}

/** Reintenta restauraciones personales pendientes que sobrevivieron reinicios. */
async function retryPendingPersonalGoogleContactRestorations(
  organizationId: string
): Promise<void> {
  const now = new Date();
  const pending = await getDb()
    .select({ state: schema.googleContactsSync, contact: schema.contact })
    .from(schema.googleContactsSync)
    .innerJoin(schema.contact, eq(schema.contact.id, schema.googleContactsSync.contactId))
    .where(
      scoped(
        schema.googleContactsSync.organizationId,
        organizationId,
        eq(schema.contact.organizationId, organizationId),
        eq(schema.contact.excludeFromGoogleSync, true),
        eq(schema.googleContactsSync.status, "skipped"),
        eq(schema.googleContactsSync.lastError, PERSONAL_EXCLUSION_REASON),
        isNotNull(schema.googleContactsSync.googleResourceName),
        or(
          isNull(schema.googleContactsSync.retryAt),
          lte(schema.googleContactsSync.retryAt, now)
        )
      )
    )
    .orderBy(asc(schema.googleContactsSync.updatedAt))
    .limit(PERSONAL_RESTORATION_BATCH_SIZE);

  let restored = 0;
  let failed = 0;
  for (const { state, contact } of pending) {
    const key = contactSyncKey(organizationId, contact.id);
    if (scheduledPersonalGoogleRestorations.has(key)) continue;
    scheduledPersonalGoogleRestorations.add(key);
    try {
      const ready = await waitForContactSync(organizationId, contact.id);
      if (!ready) continue;
      const [latestContact] = await getDb()
        .select()
        .from(schema.contact)
        .where(
          scoped(
            schema.contact.organizationId,
            organizationId,
            eq(schema.contact.id, contact.id),
            eq(schema.contact.excludeFromGoogleSync, true)
          )
        )
        .limit(1);
      const [latestState] = await getDb()
        .select()
        .from(schema.googleContactsSync)
        .where(
          scoped(
            schema.googleContactsSync.organizationId,
            organizationId,
            eq(schema.googleContactsSync.id, state.id),
            eq(schema.googleContactsSync.lastError, PERSONAL_EXCLUSION_REASON),
            isNotNull(schema.googleContactsSync.googleResourceName)
          )
        )
        .limit(1);
      if (!latestContact || !latestState) continue;
      const result = await restorePersonalGoogleContact(
        organizationId,
        latestContact,
        latestState
      );
      if (result === "restored") restored++;
      else if (result === "failed") failed++;
    } finally {
      scheduledPersonalGoogleRestorations.delete(key);
    }
  }
  if (pending.length > 0) {
    console.info(
      `[google-contacts] restauraciones personales revisadas: ${restored} restaurada(s), ${failed} pendiente(s)`
    );
  }
}

/** Restaura el nombre en Google sin alargar la petición que excluye el contacto. */
function schedulePersonalGoogleContactRestoration(
  organizationId: string,
  contactId: string
): void {
  const key = contactSyncKey(organizationId, contactId);
  if (scheduledPersonalGoogleRestorations.has(key)) return;
  scheduledPersonalGoogleRestorations.add(key);

  void (async () => {
    try {
      const syncFinished = await waitForContactSync(organizationId, contactId);
      if (!syncFinished) {
        const retry = setTimeout(() => {
          scheduledPersonalGoogleRestorations.delete(key);
          schedulePersonalGoogleContactRestoration(organizationId, contactId);
        }, ACTIVE_SYNC_POLL_MS);
        retry.unref?.();
        return;
      }

      const [contact] = await getDb()
        .select()
        .from(schema.contact)
        .where(
          scoped(
            schema.contact.organizationId,
            organizationId,
            eq(schema.contact.id, contactId)
          )
        )
        .limit(1);
      if (!contact?.excludeFromGoogleSync) return;

      const [state] = await getDb()
        .select()
        .from(schema.googleContactsSync)
        .where(
          scoped(
            schema.googleContactsSync.organizationId,
            organizationId,
            eq(schema.googleContactsSync.contactId, contactId)
          )
        )
        .limit(1);
      if (state?.googleResourceName) {
        await restorePersonalGoogleContact(organizationId, contact, state);
      }
    } catch {
      console.error("[google-contacts] no se pudo programar la restauración personal");
    } finally {
      scheduledPersonalGoogleRestorations.delete(key);
    }
  })();
}

function scheduleGoogleContactsRefresh(organizationId: string): void {
  void enqueueGoogleContactsChanges(organizationId)
    .then(() => processAllPendingGoogleContacts(organizationId))
    .catch(() => {
      console.error("[google-contacts] no se pudo actualizar la cola tras excluir un contacto");
    });
}

export async function setContactGoogleSyncExclusion(
  organizationId: string,
  contactId: string,
  excluded: boolean
): Promise<{
  contact: ContactRow;
  googleNameRestoration: "not_needed" | "restored" | "failed" | "pending";
} | null> {
  const db = getDb();
  const [contact] = await db
    .select()
    .from(schema.contact)
    .where(
      scoped(
        schema.contact.organizationId,
        organizationId,
        eq(schema.contact.id, contactId)
      )
    )
    .limit(1);
  if (!contact || contact.isGroup) return null;

  if (excluded) {
    if (!contact.excludeFromGoogleSync) {
      await db
        .update(schema.contact)
        .set({ excludeFromGoogleSync: true, updatedAt: new Date() })
        .where(
          scoped(
            schema.contact.organizationId,
            organizationId,
            eq(schema.contact.id, contactId)
          )
        );
    }
    const [currentContact] = await db
      .select()
      .from(schema.contact)
      .where(
        scoped(
          schema.contact.organizationId,
          organizationId,
          eq(schema.contact.id, contactId)
        )
      )
      .limit(1);
    if (!currentContact) return null;
    await saveSkipped(
      organizationId,
      projectionFor({ ...currentContact, excludeFromGoogleSync: true }),
      PERSONAL_EXCLUSION_REASON
    );
    await compactSuccessfulContactNumbers(organizationId);
    const [updatedContact] = await db
      .select()
      .from(schema.contact)
      .where(
        scoped(
          schema.contact.organizationId,
          organizationId,
          eq(schema.contact.id, contactId)
        )
      )
      .limit(1);
    if (!updatedContact) return null;
    const [state] = await db
      .select()
      .from(schema.googleContactsSync)
      .where(
        scoped(
          schema.googleContactsSync.organizationId,
          organizationId,
          eq(schema.googleContactsSync.contactId, contactId)
        )
      )
      .limit(1);
    const syncInFlight = inFlightContactSync.has(
      contactSyncKey(organizationId, contactId)
    );
    schedulePersonalGoogleContactRestoration(organizationId, contactId);
    scheduleGoogleContactsRefresh(organizationId);
    const googleNameRestoration =
      state?.googleResourceName || syncInFlight ? "pending" : "not_needed";
    return { contact: updatedContact, googleNameRestoration };
  }

  if (contact.excludeFromGoogleSync) {
    await db
      .update(schema.contact)
      .set({ excludeFromGoogleSync: false, updatedAt: new Date() })
      .where(
        scoped(
          schema.contact.organizationId,
          organizationId,
          eq(schema.contact.id, contactId)
        )
      );
    await db
      .update(schema.googleContactsSync)
      .set({
        status: "pending",
        lastError: null,
        retryAt: null,
        updatedAt: new Date(),
      })
      .where(
        scoped(
          schema.googleContactsSync.organizationId,
          organizationId,
          eq(schema.googleContactsSync.contactId, contactId)
        )
      );
  }
  const [updatedContact] = await db
    .select()
    .from(schema.contact)
    .where(
      scoped(
        schema.contact.organizationId,
        organizationId,
        eq(schema.contact.id, contactId)
      )
    )
    .limit(1);
  if (!updatedContact) return null;
  scheduleGoogleContactsRefresh(organizationId);
  return { contact: updatedContact, googleNameRestoration: "not_needed" };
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

async function setSkipped(row: SyncRow, projection: Projection, reason: string): Promise<void> {
  const contact = await releaseContactNumberAfterGoogleFailure(
    row.organizationId,
    projection.contact.id
  );
  const currentProjection = contact ? projectionFor(contact) : projection;
  await getDb()
    .update(schema.googleContactsSync)
    .set({
      status: "skipped",
      contentHash: currentProjection.hash,
      lastError: reason,
      retryAt: null,
      updatedAt: new Date(),
    })
    .where(scoped(schema.googleContactsSync.organizationId, row.organizationId, eq(schema.googleContactsSync.id, row.id)));
}

async function setError(
  row: SyncRow,
  error: unknown,
  contactId: string,
  googleResourceName: string | null
): Promise<void> {
  const contact = await releaseContactNumberAfterGoogleFailure(row.organizationId, contactId);
  const currentHash = contact ? projectionFor(contact).hash : row.contentHash;
  const now = new Date();
  const attempts = row.attempts + 1;
  await getDb()
    .update(schema.googleContactsSync)
    .set({
      googleResourceName: googleResourceName ?? row.googleResourceName,
      contentHash: currentHash,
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
        eq(schema.contact.excludeFromGoogleSync, false),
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

    for (const { state, contact: queuedContact } of pending) {
      result.processed++;
      const syncKey = contactSyncKey(organizationId, queuedContact.id);
      inFlightContactSync.add(syncKey);
      let googleResourceName = state.googleResourceName;
      try {
        const [latestContact] = await getDb()
          .select()
          .from(schema.contact)
          .where(
            scoped(
              schema.contact.organizationId,
              organizationId,
              eq(schema.contact.id, queuedContact.id)
            )
          )
          .limit(1);
        if (!latestContact) continue;
        const contact = latestContact;
        if (contact.excludeFromGoogleSync) {
          await saveSkipped(
            organizationId,
            projectionFor(contact),
            PERSONAL_EXCLUSION_REASON
          );
          result.skipped++;
          continue;
        }
        let projection = projectionFor(contact);
        if (!projection.phone) {
          await setSkipped(state, projection, "No tiene un teléfono internacional válido");
          result.skipped++;
          continue;
        }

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
            state.googleResourceName = null;
            googleResourceName = null;
            listCache.index = null;
          }
        }

        if (!current) {
          const match = await exactGoogleMatch(client, projection, mappedResourceNames, listCache);
          if (match.ambiguous) {
            await setSkipped(state, projection, match.ambiguous);
            result.skipped++;
            continue;
          }
          current = match.person;
        }

        const created = !current;
        if (!current) {
          await waitForGoogleWrite(organizationId);
          current = await client.createContact(googlePersonForCRM(null, projection));
          if (!current.resourceName) throw new GooglePeopleError(502, "resource_missing");
          googleResourceName = current.resourceName;
          if (listCache.index && projection.phone) {
            const matches = listCache.index.get(projection.phone) ?? [];
            listCache.index.set(projection.phone, [...matches, current]);
          }
        } else {
          current = await updateGoogleContact(organizationId, client, current, projection);
          googleResourceName = current.resourceName ?? googleResourceName;
        }

        let finalPerson = current;
        const [latestAfterGoogleWrite] = await getDb()
          .select()
          .from(schema.contact)
          .where(
            scoped(
              schema.contact.organizationId,
              organizationId,
              eq(schema.contact.id, contact.id)
            )
          )
          .limit(1);
        if (latestAfterGoogleWrite?.excludeFromGoogleSync) {
          await setSynced(state, finalPerson, projection);
          if (finalPerson.resourceName) {
            mappedResourceNames.set(finalPerson.resourceName, contact.id);
          }
          await saveSkipped(
            organizationId,
            projectionFor(latestAfterGoogleWrite),
            PERSONAL_EXCLUSION_REASON
          );
          await compactSuccessfulContactNumbers(organizationId);
          await restorePersonalGoogleContact(organizationId, latestAfterGoogleWrite, {
            ...state,
            googleResourceName: finalPerson.resourceName ?? googleResourceName,
          });
          result.skipped++;
          continue;
        }

        const numberIsAssigned = contact.isReseller
          ? contact.resellerNumber !== null
          : contact.clientNumber !== null;
        if (!numberIsAssigned) {
          const numberedContact = await assignContactNumberAfterGoogleSync(
            organizationId,
            contact.id
          );
          projection = projectionFor(numberedContact);
          if (!googleResourceName) throw new GooglePeopleError(502, "resource_missing");
          const fresh = await client.getContact(googleResourceName);
          finalPerson = await updateGoogleContact(organizationId, client, fresh, projection);
        }

        await setSynced(state, finalPerson, projection);
        if (finalPerson.resourceName) mappedResourceNames.set(finalPerson.resourceName, contact.id);
        if (created) result.created++;
        else result.updated++;
      } catch (error) {
        await setError(state, error, queuedContact.id, googleResourceName);
        result.errors++;
        if (error instanceof GooglePeopleError) {
          if (error.status === 401 || error.status === 403) {
            await markGoogleContactsError(organizationId);
            credentialFailed = true;
            break;
          }
          // Un 429 o un error transitorio afecta al resto de la tanda. Parar
          // evita disparar más solicitudes y deja el trabajo para el backoff.
          if (error.status === 429 || error.status === 0 || error.status >= 500) break;
        } else {
          // Una falla de red interna también debe detener la tanda: las filas
          // restantes siguen pendientes y se retoman en la siguiente revisión.
          break;
        }
      } finally {
        inFlightContactSync.delete(syncKey);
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
  let total = 0;
  let latestError: string | null = null;
  let transientErrors = 0;
  for (const row of rows) {
    if (
      row.lastError === PERSONAL_EXCLUSION_REASON ||
      row.lastError === PERSONAL_EXCLUSION_RESTORED_REASON
    ) continue;
    total++;
    counts[row.status]++;
    if (row.status === "error" && row.lastError) {
      latestError = row.lastError;
      if (
        row.lastError === "Límite temporal de Google; se reintentará" ||
        row.lastError === "Google no respondió; se reintentará" ||
        row.lastError === "Fallo temporal de sincronización"
      ) {
        transientErrors++;
      }
    }
  }
  return { ...counts, total, latestError, transientErrors };
}

async function processAllPendingGoogleContacts(organizationId: string): Promise<void> {
  for (let batch = 0; batch < 100; batch++) {
    const result = await processGoogleContactsBatch(organizationId, BATCH_SIZE);
    if (result.processed === 0 || result.processed < BATCH_SIZE || result.errors > 0) return;
  }
}

export async function reconcileConnectedGoogleContacts(): Promise<number> {
  let nextPollDelay = IDLE_SYNC_POLL_MS;
  const connections = await getDb()
    .select({ organizationId: schema.googleContactsCredentials.organizationId })
    .from(schema.googleContactsCredentials)
    .where(eq(schema.googleContactsCredentials.status, "connected"));
  for (const connection of connections) {
    let stillConnected = true;
    try {
      await releaseNumbersForUnmigratedContacts(connection.organizationId);
      for (let pass = 0; pass < 5; pass++) {
        await enqueueGoogleContactsChanges(connection.organizationId);
        await retryPendingPersonalGoogleContactRestorations(connection.organizationId);
        await processAllPendingGoogleContacts(connection.organizationId);
        const [latestConnection] = await getDb()
          .select({ status: schema.googleContactsCredentials.status })
          .from(schema.googleContactsCredentials)
          .where(scoped(schema.googleContactsCredentials.organizationId, connection.organizationId))
          .limit(1);
        if (latestConnection?.status !== "connected") {
          await releaseNumbersForUnmigratedContacts(connection.organizationId);
          stillConnected = false;
          break;
        }
        const summary = await googleContactsSyncSummary(connection.organizationId);
        const numbersCompacted = await compactSuccessfulContactNumbers(connection.organizationId);
        // Aunque haya un error temporal, se dejan consecutivos contiguos entre
        // los contactos confirmados. Sus etiquetas se vuelven a enviar en la
        // siguiente revisión, respetando el backoff de Google.
        if (
          summary.pending > 0 ||
          summary.transientErrors > 0 ||
          !numbersCompacted
        ) {
          break;
        }
      }
    } catch (error) {
      // El worker no debe detener el CRM ni evitar que otra organización sincronice.
      console.error(
        "[google-contacts] tanda fallida:",
        error instanceof GooglePeopleError ? error.reason : "fallo interno"
      );
      nextPollDelay = Math.min(nextPollDelay, 60_000);
    }
    if (stillConnected) {
      try {
        nextPollDelay = Math.min(
          nextPollDelay,
          await googleContactsOrganizationPollDelay(connection.organizationId)
        );
      } catch {
        nextPollDelay = Math.min(nextPollDelay, 60_000);
      }
    }
  }
  return nextPollDelay;
}
