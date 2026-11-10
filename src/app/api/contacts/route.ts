import { and, asc, count, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { normalizeMx } from "@/lib/meta/client";
import { digitsOnly, normalizeText } from "@/lib/search";
import { serializeContact } from "@/server/contacts";
import { createLeadForContact } from "@/server/inbox/lead-activity";
import {
  deferContactNumbersToGoogleSync,
  releaseContactNumbers,
  reserveContactNumbers,
} from "@/server/contact-number";

export const dynamic = "force-dynamic";

/** Búsqueda por nombre sin distinguir acentos y por dígitos del teléfono. */

export const GET = withAuth(async (session, req: Request) => {
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim();
  const stage = url.searchParams.get("stage")?.trim();
  const includeArchived = url.searchParams.get("archived") === "true";
  const requestedPage = Math.max(
    1,
    Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1
  );
  const requestedPageSize = Number.parseInt(url.searchParams.get("pageSize") ?? "20", 10);
  const pageSize = [10, 20, 30].includes(requestedPageSize) ? requestedPageSize : 20;
  const sort = url.searchParams.get("sort") ?? "client_asc";
  const sortOrder = ["client_asc", "client_desc", "name_asc"].includes(sort)
    ? sort
    : "client_asc";

  const db = getDb();

  // Etapa de cada contacto en una consulta aparte: una subconsulta
  // correlacionada aquí choca con el `id` de `lead` ("column reference id is
  // ambiguous"), y un join duplicaría contactos con más de un lead.
  const leadStages = await db
    .select({
      contactId: schema.lead.contactId,
      stageName: schema.pipelineStage.name,
      priority: schema.lead.priority,
    })
    .from(schema.lead)
    .innerJoin(
      schema.pipelineStage,
      eq(schema.pipelineStage.id, schema.lead.stageId)
    )
    .where(scoped(schema.lead.organizationId, session.organizationId));
  const stageByContact = new Map(
    leadStages.map((r) => [r.contactId, r.stageName])
  );
  const priorityByContact = new Map(
    leadStages.map((r) => [r.contactId, r.priority])
  );

  const qDigits = q ? digitsOnly(q) : "";
  // El patrón viaja normalizado igual que la columna, y con los comodines de
  // LIKE escapados para que un "%" tecleado no liste todo.
  const qLike = q ? normalizeText(q).replace(/[\\%_]/g, "\\$&") : "";
  const search =
    q && q.length > 0
      ? or(
          // MariaDB no ofrece TRANSLATE(). Usa una collation Unicode
          // que ignora acentos, disponible en MySQL y MariaDB, para que
          // "jose" también encuentre "José".
          sql`convert(lower(${schema.contact.name}) using utf8mb4) collate utf8mb4_unicode_ci
              like convert(${`%${qLike}%`} using utf8mb4) collate utf8mb4_unicode_ci`,
          // Un dígito suelto barrería el directorio entero: mínimo 3.
          qDigits.length >= 3
            ? or(
                sql`regexp_replace(coalesce(${schema.contact.phone}, ''), '[^0-9]', '')
                    like ${`%${qDigits}%`}`,
                // En algunos chats el teléfono existe en la identidad de
                // WhatsApp aunque `phone` esté vacío. No interpretar BSUIDs
                // ni identidades de otros canales como números telefónicos.
                and(
                  eq(schema.contact.channel, "whatsapp"),
                  sql`${schema.contact.waIdentity} not like 'bsuid:%'`,
                  sql`regexp_replace(coalesce(${schema.contact.waIdentity}, ''), '[^0-9]', '')
                      like ${`%${qDigits}%`}`
                )
              )
            : undefined,
          qDigits.length >= 1
          ? sql`cast(coalesce(${schema.contact.clientNumber}, ${schema.contact.resellerNumber}, 0) as char) like ${`%${qDigits}%`}`
            : undefined
        )
      : undefined;

  // El filtro de etapa se aplica ANTES del límite: si no, un contacto de la
  // etapa buscada podría quedar fuera por el corte de 200.
  const stageContactIds = stage
    ? leadStages.filter((r) => r.stageName === stage).map((r) => r.contactId)
    : null;
  if (stageContactIds?.length === 0) {
    return Response.json({
      contacts: [],
      total: 0,
      page: 1,
      pageSize,
      pageCount: 0,
    });
  }

  const filters = scoped(
    schema.contact.organizationId,
    session.organizationId,
    eq(schema.contact.isGroup, false),
    eq(schema.contact.isSystem, false),
    includeArchived ? undefined : isNull(schema.contact.archivedAt),
    search,
    stageContactIds ? inArray(schema.contact.id, stageContactIds) : undefined
  );
  const [countRow] = await db
    .select({ total: count() })
    .from(schema.contact)
    .where(filters);
  const total = Number(countRow?.total ?? 0);
  const pageCount = Math.ceil(total / pageSize);
  const page = pageCount === 0 ? 1 : Math.min(requestedPage, pageCount);
  const consecutive = sql`coalesce(${schema.contact.clientNumber}, ${schema.contact.resellerNumber})`;
  const missingConsecutive = sql`case when ${consecutive} is null then 1 else 0 end`;
  const clientOrder = sortOrder === "client_desc" ? desc(consecutive) : asc(consecutive);
  const orderBy =
    sortOrder === "name_asc"
      ? [asc(schema.contact.name), missingConsecutive, asc(consecutive)]
      : [missingConsecutive, clientOrder, asc(schema.contact.name)];

  const rows = await db
    .select()
    .from(schema.contact)
    .where(filters)
    .orderBy(...orderBy)
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const contacts = rows
    .map((c) =>
      serializeContact(
        c,
        stageByContact.get(c.id) ?? null,
        priorityByContact.get(c.id) ?? null
      )
    );
  return Response.json({ contacts, total, page, pageSize, pageCount });
});

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  /**
   * EXIGE código de país. Un número local crearía un contacto que jamás casaría
   * con los mensajes entrantes —Meta siempre manda la identidad completa— y el
   * dueño acabaría con dos fichas de la misma persona. No se asume un país:
   * diez dígitos son válidos en varios, y asumir mal produce un número
   * silenciosamente equivocado.
   */
  phone: z
    .string()
    .trim()
    .regex(/^\d{7,15}$/, "Teléfono en dígitos, con código de país (ej. 5215512345678)"),
  notes: z.string().max(4000).optional(),
  source: z.enum(["anuncio", "organico", "referido", "conocido", "otro"]).optional(),
  /** Etapa inicial del lead; si no viene, la primera abierta del tablero. */
  stageId: z.string().min(1).optional(),
});

export const POST = withAuth(async (session, req: Request) => {
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;

  const db = getDb();
  // 003: la identidad WhatsApp se deriva del teléfono normalizado.
  const phone = normalizeMx(body.data.phone);
  const existing = await db
    .select({ id: schema.contact.id })
    .from(schema.contact)
    .where(
      scoped(
        schema.contact.organizationId,
        session.organizationId,
        eq(schema.contact.channel, "whatsapp"),
        eq(schema.contact.waIdentity, phone)
      )
    )
    .limit(1);
  if (existing[0]) {
    return apiError(409, "duplicate", "Ya existe un contacto con ese teléfono");
  }

  const id = newId("contact");
  const deferredNumber = deferContactNumbersToGoogleSync();
  const [clientNumber] = deferredNumber
    ? [null]
    : await reserveContactNumbers(session.organizationId);
  if (!deferredNumber && clientNumber === undefined) throw new Error("No se pudo reservar el consecutivo del contacto");
  await db
    .insert(schema.contact)
    .ignore()
    .values({
      id,
      organizationId: session.organizationId,
      name: body.data.name,
      clientNumber: clientNumber ?? null,
      phone,
      waIdentity: phone,
      notes: body.data.notes ?? null,
      source: body.data.source ?? null,
    });
  const inserted = await db
    .select()
    .from(schema.contact)
    .where(eq(schema.contact.id, id))
    .limit(1);
  if (!inserted[0]) {
    if (typeof clientNumber === "number") {
      await releaseContactNumbers(session.organizationId, [clientNumber]);
    }
    return apiError(409, "duplicate", "Ya existe un contacto con ese teléfono");
  }

  // Y su lead: un contacto sin lead es invisible en el Pipeline, que es la
  // pantalla donde se trabaja el embudo. Dar de alta a alguien y no verlo ahí
  // es la mitad de la función.
  const lead = await createLeadForContact({
    organizationId: session.organizationId,
    contactId: inserted[0].id,
    stageId: body.data.stageId,
    source: "dueno",
    actorUserId: session.userId,
  });
  if (!lead) {
    return apiError(
      422,
      "no_stage",
      "El tablero no tiene etapas abiertas donde colocar al prospecto"
    );
  }

  return Response.json(
    { contact: serializeContact(inserted[0]), lead: { id: lead.id } },
    { status: 201 }
  );
});
