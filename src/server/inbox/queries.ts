import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, like, lt, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { replyWindow } from "@/server/inbox/window";
import { conversationWindowPolicy } from "@/server/inbox/window-policy";
import { contactCountryFlag } from "@/lib/phone-country";
import { isoDateOrNull } from "@/lib/iso-date";
import { capabilitiesFor } from "@/server/channels/capabilities";
import { publish } from "@/server/events/bus";
import { whatsappDeliveryAddressAvailable } from "@/lib/whatsapp-delivery-address";
import { whatsappTransport } from "@/server/whatsapp/transport";
import type { Channel } from "@/lib/channels";
import type { ConversationDto } from "@/lib/types";
import { inboundConversationDateCondition } from "./date-filter";

async function tagsByConversation(
  organizationId: string,
  conversationIds: string[]
): Promise<Map<string, ConversationDto["tags"]>> {
  const grouped = new Map<string, ConversationDto["tags"]>();
  if (conversationIds.length === 0) return grouped;

  const rows = await getDb()
    .select({
      conversationId: schema.conversationTagAssignment.conversationId,
      id: schema.conversationTag.id,
      name: schema.conversationTag.name,
      color: schema.conversationTag.color,
    })
    .from(schema.conversationTagAssignment)
    .innerJoin(
      schema.conversationTag,
      and(
        eq(schema.conversationTag.id, schema.conversationTagAssignment.tagId),
        eq(schema.conversationTag.organizationId, schema.conversationTagAssignment.organizationId)
      )
    )
    .where(
      and(
        eq(schema.conversationTagAssignment.organizationId, organizationId),
        inArray(schema.conversationTagAssignment.conversationId, conversationIds)
      )
    )
    .orderBy(asc(schema.conversationTag.name));

  for (const row of rows) {
    const tags = grouped.get(row.conversationId) ?? [];
    tags.push({ id: row.id, name: row.name, color: row.color });
    grouped.set(row.conversationId, tags);
  }
  return grouped;
}

/**
 * 018 — El anuncio de origen viaja con la conversación. La llave única
 * (organización, conversación) garantiza a lo más una fila por renglón, así
 * que el LEFT JOIN no multiplica la lista.
 */
const anuncioDeLaConversacion = and(
  eq(schema.adAttribution.organizationId, schema.conversation.organizationId),
  eq(schema.adAttribution.conversationId, schema.conversation.id)
);

const anuncioDeLista = {
  id: schema.adAttribution.id,
  headline: schema.adAttribution.headline,
  sourceId: schema.adAttribution.sourceId,
  sourceType: schema.adAttribution.sourceType,
};

const whatsappAccountDeConversacion = and(
  eq(schema.whatsappWebAccount.id, schema.conversation.whatsappWebAccountId),
  eq(schema.whatsappWebAccount.organizationId, schema.conversation.organizationId)
);

const whatsappAccountDeLista = {
  id: schema.whatsappWebAccount.id,
  label: schema.whatsappWebAccount.label,
  phone: schema.whatsappWebAccount.phone,
};

function aAnuncioDeLista(
  fila: {
    id: string | null;
    headline: string | null;
    sourceId: string | null;
    sourceType: string | null;
  } | null
): ConversationDto["anuncio"] {
  // Sin fila, drizzle devuelve el objeto con todo en null (o null a secas).
  if (!fila?.id) return null;
  return {
    headline: fila.headline,
    sourceId: fila.sourceId,
    sourceType: fila.sourceType,
  };
}

export async function listConversations(
  organizationId: string,
  since?: Date,
  ids?: string[]
): Promise<ConversationDto[]> {
  const db = getDb();
  const previewSql = sql<string | null>`(
    select coalesce(nullif(trim(m.text), ''), case when m.type = 'text'
      then 'Mensaje sin contenido disponible' else m.type end)
    from message m
    where m.organization_id = ${organizationId}
      and m.conversation_id = ${schema.conversation.id}
    order by m.created_at desc
    limit 1
  )`;
  const stageSql = sql<string | null>`(
    select s.name from lead l
    join pipeline_stage s on s.id = l.stage_id
    where l.organization_id = ${organizationId} and l.contact_id = ${schema.contact.id}
    limit 1
  )`;

  const rows = await db
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
      preview: previewSql,
      stageName: stageSql,
      anuncio: anuncioDeLista,
      whatsappAccount: whatsappAccountDeLista,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .leftJoin(schema.adAttribution, anuncioDeLaConversacion)
    .leftJoin(schema.whatsappWebAccount, whatsappAccountDeConversacion)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.isTest, false),
        eq(schema.contact.isSystem, false),
        ids?.length ? inArray(schema.conversation.id, ids) : undefined,
        since && !ids?.length ? or(gt(schema.conversation.updatedAt, since), gt(schema.contact.updatedAt, since)) : undefined
      )
    )
    .orderBy(desc(sql`coalesce(${schema.conversation.lastMessageAt}, ${schema.conversation.createdAt})`));

  const tags = await tagsByConversation(
    organizationId,
    rows.map((row) => row.conversation.id)
  );

  return rows.map((r) =>
    serializeConversation(
      r.conversation,
      r.contact,
      r.preview,
      r.stageName,
      aAnuncioDeLista(r.anuncio),
      r.whatsappAccount?.id ? r.whatsappAccount : null,
      tags.get(r.conversation.id) ?? []
    )
  );
}

export async function getConversation(
  organizationId: string,
  conversationId: string
) {
  const db = getDb();
  const rows = await db
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
      anuncio: anuncioDeLista,
      whatsappAccount: whatsappAccountDeLista,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .leftJoin(schema.adAttribution, anuncioDeLaConversacion)
    .leftJoin(schema.whatsappWebAccount, whatsappAccountDeConversacion)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const tags = await tagsByConversation(organizationId, [row.conversation.id]);
  return {
    ...row,
    anuncio: aAnuncioDeLista(row.anuncio),
    whatsappAccount: row.whatsappAccount?.id ? row.whatsappAccount : null,
    tags: tags.get(row.conversation.id) ?? [],
  };
}

export async function listMessages(
  organizationId: string,
  conversationId: string,
  since?: Date
) {
  const db = getDb();
  return db
    .select({ message: schema.message, media: schema.mediaAsset })
    .from(schema.message)
    .leftJoin(
      schema.mediaAsset,
      eq(schema.message.mediaAssetId, schema.mediaAsset.id)
    )
    .where(
      scoped(
        schema.message.organizationId,
        organizationId,
        eq(schema.message.conversationId, conversationId),
        since ? gt(schema.message.createdAt, since) : undefined
      )
    )
    // La interfaz muestra `waTimestamp`; ordenar solo por createdAt separa
    // mensajes sincronizados tarde y puede intercalar conversaciones a la vista.
    .orderBy(
      asc(
        sql`coalesce(${schema.message.waTimestamp}, ${schema.message.createdAt})`
      ),
      asc(schema.message.createdAt),
      asc(schema.message.id)
    );
}

/** Página estable por la misma cronología que presenta el hilo, sin OFFSET. */
export async function listMessagePage(
  organizationId: string,
  conversationId: string,
  limit: number,
  before?: string
) {
  const db = getDb();
  const time = sql<Date>`coalesce(${schema.message.waTimestamp}, ${schema.message.createdAt})`;
  let cursor;
  if (before) {
    [cursor] = await db.select().from(schema.message).where(scoped(
      schema.message.organizationId, organizationId,
      eq(schema.message.conversationId, conversationId), eq(schema.message.id, before)
    )).limit(1);
    if (!cursor) return { rows: [], hasMore: false, nextBefore: null };
  }
  const cursorTime = cursor?.waTimestamp ?? cursor?.createdAt;
  const rows = await db.select({ message: schema.message, media: schema.mediaAsset })
    .from(schema.message)
    .leftJoin(schema.mediaAsset, and(
      eq(schema.message.mediaAssetId, schema.mediaAsset.id),
      eq(schema.message.organizationId, schema.mediaAsset.organizationId)
    ))
    .where(scoped(schema.message.organizationId, organizationId,
      eq(schema.message.conversationId, conversationId),
      cursor && cursorTime ? or(
        lt(time, cursorTime),
        and(eq(time, cursorTime), lt(schema.message.createdAt, cursor.createdAt)),
        and(eq(time, cursorTime), eq(schema.message.createdAt, cursor.createdAt), lt(schema.message.id, cursor.id))
      ) : undefined
    ))
    .orderBy(desc(time), desc(schema.message.createdAt), desc(schema.message.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit).reverse();
  return { rows: page, hasMore: rows.length > limit, nextBefore: page[0]?.message.id ?? null };
}

/** Página cronológica centrada en un mensaje encontrado desde la búsqueda. */
export async function listMessagePageAround(
  organizationId: string,
  conversationId: string,
  limit: number,
  messageId: string
) {
  const db = getDb();
  const time = sql<Date>`coalesce(${schema.message.waTimestamp}, ${schema.message.createdAt})`;
  const [target] = await db.select({ message: schema.message, media: schema.mediaAsset })
    .from(schema.message)
    .leftJoin(schema.mediaAsset, and(
      eq(schema.message.mediaAssetId, schema.mediaAsset.id),
      eq(schema.message.organizationId, schema.mediaAsset.organizationId)
    ))
    .where(scoped(schema.message.organizationId, organizationId,
      eq(schema.message.conversationId, conversationId), eq(schema.message.id, messageId)
    ))
    .limit(1);
  if (!target) return { rows: [], hasMore: false, nextBefore: null, hasNewer: false, nextAfter: null };

  const targetTime = target.message.waTimestamp ?? target.message.createdAt;
  const olderLimit = Math.floor((limit - 1) / 2);
  const newerLimit = limit - olderLimit - 1;
  const olderCondition = or(
    lt(time, targetTime),
    and(eq(time, targetTime), lt(schema.message.createdAt, target.message.createdAt)),
    and(eq(time, targetTime), eq(schema.message.createdAt, target.message.createdAt), lt(schema.message.id, target.message.id))
  );
  const newerCondition = or(
    gt(time, targetTime),
    and(eq(time, targetTime), gt(schema.message.createdAt, target.message.createdAt)),
    and(eq(time, targetTime), eq(schema.message.createdAt, target.message.createdAt), gt(schema.message.id, target.message.id))
  );
  const [older, newer] = await Promise.all([
    olderLimit > 0 ? db.select({ message: schema.message, media: schema.mediaAsset })
      .from(schema.message)
      .leftJoin(schema.mediaAsset, and(
        eq(schema.message.mediaAssetId, schema.mediaAsset.id),
        eq(schema.message.organizationId, schema.mediaAsset.organizationId)
      ))
      .where(scoped(schema.message.organizationId, organizationId,
        eq(schema.message.conversationId, conversationId), olderCondition
      ))
      .orderBy(desc(time), desc(schema.message.createdAt), desc(schema.message.id))
      .limit(olderLimit + 1) : Promise.resolve([]),
    db.select({ message: schema.message, media: schema.mediaAsset })
      .from(schema.message)
      .leftJoin(schema.mediaAsset, and(
        eq(schema.message.mediaAssetId, schema.mediaAsset.id),
        eq(schema.message.organizationId, schema.mediaAsset.organizationId)
      ))
      .where(scoped(schema.message.organizationId, organizationId,
        eq(schema.message.conversationId, conversationId), newerCondition
      ))
      .orderBy(asc(time), asc(schema.message.createdAt), asc(schema.message.id))
      .limit(newerLimit + 1),
  ]);
  const olderPage = older.slice(0, olderLimit).reverse();
  const newerPage = newer.slice(0, newerLimit);
  return {
    rows: [...olderPage, target, ...newerPage],
    hasMore: older.length > olderLimit,
    nextBefore: olderPage[0]?.message.id ?? null,
    hasNewer: newer.length > newerLimit,
    nextAfter: newerPage.at(-1)?.message.id ?? target.message.id,
  };
}

/** Carga la página siguiente después de una página centrada en una búsqueda. */
export async function listMessagePageAfter(
  organizationId: string,
  conversationId: string,
  limit: number,
  after: string
) {
  const db = getDb();
  const time = sql<Date>`coalesce(${schema.message.waTimestamp}, ${schema.message.createdAt})`;
  const [cursor] = await db.select().from(schema.message).where(scoped(
    schema.message.organizationId, organizationId,
    eq(schema.message.conversationId, conversationId), eq(schema.message.id, after)
  )).limit(1);
  if (!cursor) return { rows: [], hasNewer: false, nextAfter: null };
  const cursorTime = cursor.waTimestamp ?? cursor.createdAt;
  const rows = await db.select({ message: schema.message, media: schema.mediaAsset })
    .from(schema.message)
    .leftJoin(schema.mediaAsset, and(
      eq(schema.message.mediaAssetId, schema.mediaAsset.id),
      eq(schema.message.organizationId, schema.mediaAsset.organizationId)
    ))
    .where(scoped(schema.message.organizationId, organizationId,
      eq(schema.message.conversationId, conversationId), or(
        gt(time, cursorTime),
        and(eq(time, cursorTime), gt(schema.message.createdAt, cursor.createdAt)),
        and(eq(time, cursorTime), eq(schema.message.createdAt, cursor.createdAt), gt(schema.message.id, cursor.id))
      )
    ))
    .orderBy(asc(time), asc(schema.message.createdAt), asc(schema.message.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  return { rows: page, hasNewer: rows.length > limit, nextAfter: page.at(-1)?.message.id ?? null };
}

export type MessageSearchResult = {
  conversationId: string;
  messageId: string;
  text: string | null;
  direction: "in" | "out";
  type: string;
  createdAt: Date;
  channel: Channel;
  contactName: string;
  contactPhone: string | null;
  clientNumber: number | null;
  resellerNumber: number | null;
};

/** Busca texto del historial en toda la organización usando FULLTEXT de MariaDB. */
export async function searchMessages(
  organizationId: string,
  query: string,
  limit = 40,
  receivedOn?: string,
  hiddenOnly = false,
): Promise<{ results: MessageSearchResult[]; hasMore: boolean }> {
  const tokens = [...new Set(query.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .match(/[\p{L}\p{N}]{2,}/gu) ?? [])].slice(0, 8);
  const ftsQuery = tokens.filter((token) => token.length >= 3)
    .map((token) => `+${token}*`).join(" ");
  const db = getDb();
  const fields = {
    conversationId: schema.conversation.id,
    messageId: schema.message.id,
    text: schema.message.text,
    direction: schema.message.direction,
    type: schema.message.type,
    createdAt: sql<Date>`coalesce(${schema.message.waTimestamp}, ${schema.message.createdAt})`,
    channel: schema.conversation.channel,
    contactName: schema.contact.name,
    contactPhone: schema.contact.phone,
    clientNumber: schema.contact.clientNumber,
    resellerNumber: schema.contact.resellerNumber,
  };
  const base = () => db.select(fields)
    .from(schema.message)
    .innerJoin(schema.conversation, and(
      eq(schema.message.conversationId, schema.conversation.id),
      eq(schema.message.organizationId, schema.conversation.organizationId)
    ))
    .innerJoin(schema.contact, and(
      eq(schema.conversation.contactId, schema.contact.id),
      eq(schema.conversation.organizationId, schema.contact.organizationId)
    ));

  let rows: MessageSearchResult[] = [];
  if (ftsQuery) {
    const score = sql<number>`match(${schema.message.text}) against (${ftsQuery} in boolean mode)`;
    rows = await base().where(scoped(schema.message.organizationId, organizationId,
      eq(schema.conversation.isTest, false), sql`${schema.message.text} is not null`,
      hiddenOnly ? isNotNull(schema.conversation.hiddenAt) : isNull(schema.conversation.hiddenAt),
      receivedOn ? inboundConversationDateCondition(organizationId, receivedOn) : undefined,
      sql`match(${schema.message.text}) against (${ftsQuery} in boolean mode)`
    )).orderBy(desc(score), desc(schema.message.createdAt)).limit(limit + 1) as MessageSearchResult[];
  }

  // FULLTEXT omite tokens cortos y ciertos signos. El fallback mantiene esa
  // búsqueda disponible, pero solo se ejecuta si el índice no halló nada.
  if (rows.length === 0) {
    const escaped = query.replace(/[\\%_]/g, "\\$&");
    rows = await base().where(scoped(schema.message.organizationId, organizationId,
      eq(schema.conversation.isTest, false), sql`${schema.message.text} is not null`,
      hiddenOnly ? isNotNull(schema.conversation.hiddenAt) : isNull(schema.conversation.hiddenAt),
      receivedOn ? inboundConversationDateCondition(organizationId, receivedOn) : undefined,
      like(schema.message.text, `%${escaped}%`)
    )).orderBy(desc(schema.message.createdAt)).limit(limit + 1) as MessageSearchResult[];
  }
  return { results: rows.slice(0, limit), hasMore: rows.length > limit };
}

export function serializeConversation(
  c: typeof schema.conversation.$inferSelect,
  contact: typeof schema.contact.$inferSelect,
  preview: string | null = null,
  stageName: string | null = null,
  anuncio: ConversationDto["anuncio"] = null,
  whatsappAccount: ConversationDto["whatsappAccount"] = null,
  tags: ConversationDto["tags"] = []
): ConversationDto {
  const caps = capabilitiesFor(c.channel);
  // 024: la extensión humana solo existe en los canales que la declaran.
  const reply =
    caps.humanAgentWindowMs !== null
      ? replyWindow(c.channel, c.lastInboundAt)
      : null;
  const window = conversationWindowPolicy(c.channel, c.lastInboundAt);
  return {
    id: c.id,
    channel: c.channel,
    contact: {
      id: contact.id,
      name: contact.name,
      phone: contact.phone,
      whatsappAddressAvailable: whatsappDeliveryAddressAvailable(
        {
          channel: c.channel,
          isGroup: contact.isGroup,
          phone: contact.phone,
          waIdentity: contact.waIdentity,
          waUserId: contact.waUserId,
        },
        whatsappTransport()
      ),
      isGroup: contact.isGroup,
      clientNumber: contact.clientNumber,
      isReseller: contact.isReseller,
      resellerNumber: contact.resellerNumber,
      countryFlag: contactCountryFlag(contact.phone, contact.waIdentity),
      profilePhotoUrl: contact.profilePhotoAssetId
        ? `/api/media/${contact.profilePhotoAssetId}`
        : null,
    },
    whatsappAccount,
    stageName,
    tags,
    aiEnabled: c.aiEnabled,
    handoffAt: isoDateOrNull(c.handoffAt),
    handoffReason: c.handoffReason,
    hiddenAt: isoDateOrNull(c.hiddenAt),
    lastInboundAt: isoDateOrNull(c.lastInboundAt),
    lastMessageAt: isoDateOrNull(c.lastMessageAt),
    unreadCount: c.unreadCount,
    windowOpen: window.open,
    windowRemainingMs: window.remainingMs,
    windowPolicyApplies: window.applies,
    humanWindow: reply
      ? { open: reply.humanAgentTag, remainingMs: reply.humanAgentTag ? reply.operatorRemainingMs : 0 }
      : null,
    composer: { media: caps.outboundMedia, structured: caps.structuredMessages },
    preview,
    anuncio,
  };
}

export async function updateConversation(
  organizationId: string,
  conversationId: string,
  patch: {
    aiEnabled?: boolean;
    reactivate?: boolean;
    resumePending?: boolean;
    handoff?: boolean;
    markRead?: boolean;
    markUnread?: boolean;
  }
) {
  const db = getDb();
  const rows = await db
    .select({ isGroup: schema.contact.isGroup })
    .from(schema.conversation)
    .innerJoin(schema.contact, eq(schema.conversation.contactId, schema.contact.id))
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  const isGroup = rows[0]?.isGroup ?? false;
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.aiEnabled !== undefined || patch.reactivate || patch.handoff) set.aiControlVersion = sql`${schema.conversation.aiControlVersion}+1`;
  if (patch.resumePending) set.aiResumedAt = new Date();
  if (isGroup) {
    set.aiEnabled = false;
  } else if (patch.aiEnabled !== undefined) {
    set.aiEnabled = patch.aiEnabled;
  }
  if (patch.reactivate && !isGroup) {
    set.handoffAt = null;
    set.handoffReason = null;
    set.aiEnabled = patch.aiEnabled ?? true;
  }
  if (patch.handoff && !isGroup) {
    set.handoffAt = new Date();
    set.handoffReason = "soporte";
    set.aiEnabled = false;
  }
  if (patch.markRead) set.unreadCount = 0;
  else if (patch.markUnread) set.unreadCount = 1;

  await db
    .update(schema.conversation)
    .set(set)
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, conversationId)
      )
    );
  const updated = await db
    .select()
    .from(schema.conversation)
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  return updated[0] ?? null;
}

export type ConversationReadTarget = {
  id: string;
  unreadCount: number;
  channel: Channel;
  whatsappWebAccountId: string | null;
  identity: string;
  phone: string | null;
  name: string;
  isGroup: boolean;
};

/** Obtiene chats de la organización; opcionalmente incluye los que ya están leídos en el CRM. */
export async function getConversationReadTargets(
  organizationId: string,
  conversationIds: string[],
  includeAlreadyRead = false
): Promise<ConversationReadTarget[]> {
  if (conversationIds.length === 0) return [];
  const conditions = [
    eq(schema.conversation.organizationId, organizationId),
    eq(schema.conversation.isTest, false),
    inArray(schema.conversation.id, conversationIds),
  ];
  if (!includeAlreadyRead) conditions.push(gt(schema.conversation.unreadCount, 0));
  return getDb()
    .select({
      id: schema.conversation.id,
      unreadCount: schema.conversation.unreadCount,
      channel: schema.conversation.channel,
      whatsappWebAccountId: schema.conversation.whatsappWebAccountId,
      identity: schema.contact.waIdentity,
      phone: schema.contact.phone,
      name: schema.contact.name,
      isGroup: schema.contact.isGroup,
    })
    .from(schema.conversation)
    .innerJoin(schema.contact, eq(schema.conversation.contactId, schema.contact.id))
    .where(and(...conditions));
}

/** Marca en bloque como leídos solo los contadores que no cambiaron mientras se procesaba WhatsApp. */
export async function markConversationsRead(
  organizationId: string,
  targets: ConversationReadTarget[]
): Promise<string[]> {
  if (targets.length === 0) return [];
  const db = getDb();
  for (let offset = 0; offset < targets.length; offset += 20) {
    await Promise.all(targets.slice(offset, offset + 20).map((target) =>
      db.update(schema.conversation)
        .set({ unreadCount: 0, updatedAt: new Date() })
        .where(and(
          eq(schema.conversation.organizationId, organizationId),
          eq(schema.conversation.id, target.id),
          eq(schema.conversation.unreadCount, target.unreadCount)
        ))
    ));
  }
  const readRows = await db
    .select({
      id: schema.conversation.id,
      unreadCount: schema.conversation.unreadCount,
    })
    .from(schema.conversation)
    .where(and(
      eq(schema.conversation.organizationId, organizationId),
      inArray(schema.conversation.id, targets.map((target) => target.id))
    ));
  const markedIds = readRows
    .filter((conversation) => conversation.unreadCount === 0)
    .map((conversation) => conversation.id);
  // Un solo SSE hace que todas las bandejas abiertas se refresquen sin
  // disparar una petición por cada conversación de la selección.
  publish(organizationId, {
    type: "conversation.updated",
    data: { conversation: { updatedIds: targets.map((target) => target.id) } },
  });
  return markedIds;
}
