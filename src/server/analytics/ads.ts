import { and, eq, gte, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import {
  comparable,
  rate,
  type AdRowDto,
  type AdsBlockDto,
  type SourceKey,
  type SourceRowDto,
} from "@/lib/analytics";
import { SOURCE_LABELS, SOURCE_VALUES } from "@/server/contact-source";
import type { ResolvedPeriod } from "@/server/analytics/period";
import {
  effectiveSourceExpr,
  firstAttributionIdExpr,
  notLabContact,
} from "@/server/analytics/shared";

/**
 * 019 — De dónde llegan: por origen y por anuncio, SOLO en conteos.
 *
 * Sin gasto ni costo ni retorno (spec 019, D1-D2): se usan las referencias de
 * Meta y los enlaces de Marketplace identificados en el primer mensaje.
 * Contar conversaciones, prospectos y ventas no pide la API de Marketing.
 *
 * Tres conteos por fila, con significados que no se mezclan:
 *  - conversaciones: las que EMPEZARON en el periodo;
 *  - prospectos: los leads creados en el periodo;
 *  - ventas: de esos prospectos, los que hoy están en Ganado. Es una cohorte a
 *    propósito: así «ventas ÷ prospectos» es la conversión de la fila y no
 *    puede pasar de 100 %.
 */

const FUENTES: readonly SourceKey[] = [...SOURCE_VALUES, "desconocida"];

/** Cuántas filas enseña la tabla por anuncio: más no se lee en una pantalla. */
export const MAX_ANUNCIOS = 50;

export async function adsBlock(
  organizationId: string,
  period: ResolvedPeriod
): Promise<AdsBlockDto> {
  const [convsPorFuente, leadsPorFuente, convsPorAnuncio, leadsPorAnuncio, previas] =
    await Promise.all([
      conversacionesPorFuente(organizationId, period.start, period.end),
      prospectosPorFuente(organizationId, period.start, period.end),
      conversacionesPorAnuncio(organizationId, period.start, period.end),
      prospectosPorAnuncio(organizationId, period.start, period.end),
      contarConversaciones(organizationId, period.previousStart, period.previousEnd),
    ]);

  const sources = unirFuentes(convsPorFuente, leadsPorFuente);
  const ads = unirAnuncios(convsPorAnuncio, leadsPorAnuncio);
  const conversaciones = sources.reduce((a, s) => a + s.conversations, 0);
  const deAnuncio = sources.find((s) => s.value === "anuncio")?.conversations ?? 0;
  const prospectos = sources.reduce((a, s) => a + s.leads, 0);

  return {
    period: period.dto,
    conversations: comparable(conversaciones, previas),
    adShare: rate(deAnuncio, conversaciones),
    sources,
    ads,
    empty: conversaciones === 0 && prospectos === 0,
  };
}

type Conteo = { key: string | null; n: number };
type ConteoLeads = { key: string | null; leads: number; won: number };

/** Conversaciones reales que empezaron en el rango, por el origen del contacto. */
async function conversacionesPorFuente(
  organizationId: string,
  start: Date,
  end: Date
): Promise<Conteo[]> {
  return getDb()
    .select({
      key: effectiveSourceExpr(
        schema.conversation.organizationId,
        schema.conversation.contactId,
        schema.contact.source
      ),
      n: sql<number>`count(*)`,
    })
    .from(schema.conversation)
    .innerJoin(schema.contact, eq(schema.contact.id, schema.conversation.contactId))
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.isTest, false),
        gte(schema.conversation.createdAt, start),
        lt(schema.conversation.createdAt, end)
      )
    )
    .groupBy(sql`1`);
}

async function contarConversaciones(
  organizationId: string,
  start: Date,
  end: Date
): Promise<number> {
  const rows = await getDb()
    .select({ n: sql<number>`count(*)` })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.isTest, false),
        gte(schema.conversation.createdAt, start),
        lt(schema.conversation.createdAt, end)
      )
    );
  return rows[0]?.n ?? 0;
}

/** Prospectos creados en el rango y cuántos de ellos están hoy en Ganado. */
async function prospectosPorFuente(
  organizationId: string,
  start: Date,
  end: Date
): Promise<ConteoLeads[]> {
  return getDb()
    .select({
      key: effectiveSourceExpr(
        schema.lead.organizationId,
        schema.lead.contactId,
        schema.contact.source
      ),
      leads: sql<number>`count(*)`,
      won: sql<number>`count(case when ${schema.pipelineStage.kind} = 'won' then 1 end)`,
    })
    .from(schema.lead)
    .innerJoin(schema.contact, eq(schema.contact.id, schema.lead.contactId))
    .innerJoin(schema.pipelineStage, eq(schema.pipelineStage.id, schema.lead.stageId))
    .where(
      scoped(
        schema.lead.organizationId,
        organizationId,
        gte(schema.lead.createdAt, start),
        lt(schema.lead.createdAt, end),
        notLabContact(schema.lead.contactId)
      )
    )
    .groupBy(sql`1`);
}

/** Agrupa el Marketplace inferido en una sola fila; los demás anuncios sin ID quedan separados. */
const llave = sql<string>`coalesce(${schema.adAttribution.sourceId}, case when ${schema.adAttribution.sourceType} = 'marketplace' then 'facebook-marketplace' else ${schema.adAttribution.id} end)`;
const metadatos = {
  sourceId: sql<string | null>`max(${schema.adAttribution.sourceId})`,
  sourceType: sql<string | null>`max(${schema.adAttribution.sourceType})`,
  headline: sql<string | null>`max(${schema.adAttribution.headline})`,
  imageAssetId: sql<string | null>`max(${schema.adAttribution.imageAssetId})`,
  lastAt: sql<number>`unix_timestamp(max(${schema.adAttribution.createdAt}))`,
};

type Metadatos = {
  key: string;
  sourceId: string | null;
  sourceType: string | null;
  headline: string | null;
  imageAssetId: string | null;
  lastAt: number;
};

/**
 * Conversaciones reales que empezaron en el rango, por el anuncio que las
 * abrió. Cada fila de `ad_attribution` es de UNA conversación (el primer
 * anuncio gana, 016), así que no hay doble conteo.
 */
async function conversacionesPorAnuncio(
  organizationId: string,
  start: Date,
  end: Date
): Promise<(Metadatos & { conversations: number })[]> {
  return getDb()
    .select({
      key: llave,
      ...metadatos,
      conversations: sql<number>`count(*)`,
    })
    .from(schema.adAttribution)
    .innerJoin(
      schema.conversation,
      and(
        eq(schema.conversation.id, schema.adAttribution.conversationId),
        eq(schema.conversation.isTest, false)
      )
    )
    .where(
      scoped(
        schema.adAttribution.organizationId,
        organizationId,
        gte(schema.conversation.createdAt, start),
        lt(schema.conversation.createdAt, end)
      )
    )
    .groupBy(llave);
}

/**
 * Prospectos del periodo por el anuncio que los trajo, y cuántos están hoy en
 * Ganado.
 *
 * Cada contacto cuenta UNA vez, con su PRIMER anuncio (el que enseña su
 * ficha): unir contra todas sus filas lo contaría dos veces si escribió desde
 * dos conversaciones.
 */
async function prospectosPorAnuncio(
  organizationId: string,
  start: Date,
  end: Date
): Promise<(Metadatos & { leads: number; won: number })[]> {
  return getDb()
    .select({
      key: llave,
      ...metadatos,
      leads: sql<number>`count(*)`,
      won: sql<number>`count(case when ${schema.pipelineStage.kind} = 'won' then 1 end)`,
    })
    .from(schema.lead)
    .innerJoin(schema.pipelineStage, eq(schema.pipelineStage.id, schema.lead.stageId))
    .innerJoin(
      schema.adAttribution,
      and(
        eq(schema.adAttribution.organizationId, schema.lead.organizationId),
        eq(schema.adAttribution.contactId, schema.lead.contactId),
        sql`${schema.adAttribution.id} = ${firstAttributionIdExpr(
          schema.lead.organizationId,
          schema.lead.contactId
        )}`
      )
    )
    .where(
      scoped(
        schema.lead.organizationId,
        organizationId,
        gte(schema.lead.createdAt, start),
        lt(schema.lead.createdAt, end),
        notLabContact(schema.lead.contactId)
      )
    )
    .groupBy(llave);
}

/** Las seis fuentes en su orden fijo, solo las que tienen algo. */
export function unirFuentes(convs: Conteo[], leads: ConteoLeads[]): SourceRowDto[] {
  const conv = new Map(convs.map((c) => [c.key ?? "desconocida", c.n]));
  const lead = new Map(leads.map((l) => [l.key ?? "desconocida", l]));

  return FUENTES.map((value) => {
    const l = lead.get(value);
    const won = l?.won ?? 0;
    const leadsN = l?.leads ?? 0;
    return {
      value,
      label: SOURCE_LABELS[value],
      conversations: conv.get(value) ?? 0,
      leads: leadsN,
      won,
      winRate: rate(won, leadsN),
    };
  }).filter((f) => f.conversations > 0 || f.leads > 0);
}

/**
 * Une las dos vistas por anuncio. Más conversaciones primero; a igualdad, más
 * prospectos, y luego el anuncio que trajo a alguien más recientemente, que
 * es el que el dueño está mirando.
 */
export function unirAnuncios(
  convs: (Metadatos & { conversations: number })[],
  leads: (Metadatos & { leads: number; won: number })[]
): AdRowDto[] {
  const filas = new Map<string, AdRowDto & { lastAt: number }>();
  const base = (m: Metadatos) => ({
    key: m.key,
    sourceId: m.sourceId,
    sourceType: m.sourceType,
    headline: m.headline,
    imageAssetId: m.imageAssetId,
    lastAt: m.lastAt,
    conversations: 0,
    leads: 0,
    won: 0,
    winRate: rate(0, 0),
  });

  for (const c of convs) {
    filas.set(c.key, { ...base(c), conversations: c.conversations });
  }
  for (const l of leads) {
    const fila = filas.get(l.key) ?? base(l);
    fila.leads = l.leads;
    fila.won = l.won;
    fila.winRate = rate(l.won, l.leads);
    // La imagen se descarga una vez por anuncio y puede llegar después: la que
    // haya, de cualquiera de las dos vistas.
    fila.imageAssetId ??= l.imageAssetId;
    fila.headline ??= l.headline;
    if (l.lastAt > fila.lastAt) fila.lastAt = l.lastAt;
    filas.set(l.key, fila);
  }

  return [...filas.values()]
    .sort(
      (a, b) =>
        b.conversations - a.conversations ||
        b.leads - a.leads ||
        b.lastAt - a.lastAt
    )
    .slice(0, MAX_ANUNCIOS)
    .map(({ lastAt: _lastAt, ...fila }) => fila);
}
