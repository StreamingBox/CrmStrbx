import {
  boolean,
  check,
  date as mysqlDate,
  datetime as timestamp,
  foreignKey,
  index,
  int as integer,
  json as jsonb,
  mediumtext,
  mysqlTable,
  type AnyMySqlColumn,
  type MySqlVarCharBuilderInitial,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { sql } from "drizzle-orm";

const largeTextColumns = new Set([
  "access_token",
  "answer",
  "body",
  "content",
  "error",
  "explanation",
  "escalation_rules",
  "fetch_error",
  "greeting",
  "id_token",
  "instructions",
  "last_error",
  "logo",
  "loss_note",
  "meeting_link",
  "metadata",
  "notes",
  "refresh_token",
  "reply_to_text",
  "source_url",
  "status_reason",
  "summary",
  "text",
  "user_agent",
  "webhook_secret",
  "webhook_secret_cipher",
  "webhook_secret_iv",
  "webhook_secret_tag",
  "client_secret_cipher",
  "client_secret_iv",
  "client_secret_tag",
  "google_contacts_client_secret_cipher",
  "google_contacts_client_secret_iv",
  "google_contacts_client_secret_tag",
  "google_contacts_refresh_token_cipher",
  "google_contacts_refresh_token_iv",
  "google_contacts_refresh_token_tag",
  "refresh_token_cipher",
  "refresh_token_iv",
  "refresh_token_tag",
  "secret_cipher",
  "secret_iv",
  "secret_tag",
  "token_cipher",
  "token_iv",
  "token_tag",
]);

type EnumTuple = readonly [string, ...string[]];

type StringColumn<TName extends string, TEnum extends EnumTuple | undefined> =
  TEnum extends EnumTuple
    ? MySqlVarCharBuilderInitial<TName, [TEnum[number], ...TEnum[number][]], number>
    : MySqlVarCharBuilderInitial<TName, [string, ...string[]], number>;

function text<const TName extends string, const TEnum extends EnumTuple | undefined = undefined>(
  name: TName,
  options?: { enum?: TEnum }
): StringColumn<TName, TEnum> {
  if (largeTextColumns.has(name)) {
    return mediumtext(name) as unknown as StringColumn<TName, TEnum>;
  }
  const enumValues = options?.enum
    ? [...options.enum] as [string, ...string[]]
    : undefined;
  return varchar(name, {
    length: name === "email" ? 320 : 191,
    ...(enumValues ? { enum: enumValues } : {}),
  }) as StringColumn<TName, TEnum>;
}

/**
 * Tiempo: las fechas se guardan como DATETIME en UTC. El pool fija la zona UTC
 * (ver src/lib/db/index.ts) para que lecturas y escrituras mantengan un único
 * marco temporal, sin conversiones dependientes de la zona del servidor.
 */

/* ============================================================
 * Auth (Better Auth + plugin organization)
 * ============================================================ */

export const user = mysqlTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const session = mysqlTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  activeOrganizationId: text("active_organization_id"),
});

export const account = mysqlTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const verification = mysqlTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const organization = mysqlTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").unique(),
  logo: text("logo"),
  /** Último consecutivo de cliente reservado; es monotónico por negocio. */
  lastContactNumber: integer("last_contact_number").notNull().default(0),
  createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  metadata: text("metadata"),
});

/** Una sesión QR independiente por número vinculado a WhatsApp Web. */
export const whatsappWebAccount = mysqlTable(
  "whatsapp_web_account",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    phone: text("phone"),
    /** Transporte por sesión. `web` conserva el comportamiento Chromium existente. */
    connector: text("connector", { enum: ["web", "rust"] }).notNull().default("web"),
    autoConnect: boolean("auto_connect").notNull().default(true),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [index("whatsapp_web_account_org_idx").on(t.organizationId)]
);

export const member = mysqlTable("member", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("member"),
  createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const invitation = mysqlTable("invitation", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role"),
  status: text("status").notNull().default("pending"),
  expiresAt: timestamp("expires_at").notNull(),
  inviterId: text("inviter_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/* ============================================================
 * Dominio (toda tabla lleva organization_id NOT NULL + índice org-first)
 * ============================================================ */

export const contact = mysqlTable(
  "contact",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /**
     * Llave de resolución WhatsApp (003): teléfono normalizado (521→52) o
     * `bsuid:<id>` cuando Meta no manda wa_id. Estable de por vida.
     */
    /**
     * 014: canal por el que vive este contacto. Aditivo y con default: toda
     * fila existente sigue significando exactamente lo mismo.
     */
    channel: text("channel", { enum: ["whatsapp", "instagram", "messenger", "tiktok"] })
      .notNull()
      .default("whatsapp"),
    /**
     * Llave de resolucion. WhatsApp: telefono normalizado (521 a 52) o
     * `bsuid:<id>`. Instagram (014): `ig:<IGSID>`. Estable de por vida.
     * El nombre `wa_identity` se conserva porque es contrato publicado:
     * `/api/bot/context?waIdentity=...` lo recibe y lo devuelve, y hay
     * cerebros externos que dependen de el.
     */
    waIdentity: text("wa_identity").notNull(),
    /** Teléfono como ATRIBUTO opcional (003): falta en contactos BSUID. */
    phone: text("phone"),
    /** 043: chat de grupo de WhatsApp; no es un cliente ni consume consecutivo. */
    isGroup: boolean("is_group").notNull().default(false),
    isSystem: boolean("is_system").notNull().default(false),
    /** 055: contacto personal; no se sincroniza con Google ni consume consecutivo. */
    excludeFromGoogleSync: boolean("exclude_from_google_sync").notNull().default(false),
    /** Business-Scoped User ID si se conoce (003). */
    waUserId: text("wa_user_id"),
    name: text("name").notNull(),
    /** Consecutivo visible de la ficha; null solo para identidades de prueba. */
    clientNumber: integer("client_number"),
    /** Clasificación persistente activada por la etiqueta Revendedor. */
    isReseller: boolean("is_reseller").notNull().default(false),
    /** Consecutivo independiente de revendedor, estable aunque se quite la etiqueta. */
    resellerNumber: integer("reseller_number"),
    /** 048 — Foto de perfil cacheada en media privada del CRM. */
    profilePhotoAssetId: text("profile_photo_asset_id").references(
      () => mediaAsset.id,
      { onDelete: "set null" }
    ),
    /** Hash de la URL temporal de WhatsApp para evitar descargar la misma foto. */
    profilePhotoHash: varchar("profile_photo_hash", { length: 64 }),
    /**
     * Quién puso este nombre.
     *
     * `perfil` = lo trajo WhatsApp y puede seguir actualizandose solo;
     * `manual` = lo escribio una persona en el CRM y NADIE lo pisa.
     *
     * Existe porque las dos cosas se necesitan a la vez: un contacto que
     * cambia su nombre de WhatsApp tiene que reflejarse (#51), y el operador
     * que renombro a alguien como "Juan - obra Polanco" no puede perder ese
     * trabajo con el siguiente mensaje.
     */
    nameSource: text("name_source", { enum: ["perfil", "manual"] })
      .notNull()
      .default("perfil"),
    notes: text("notes"),
    /**
     * Ficha de calificación que levanta un cerebro externo por
     * `PUT /api/bot/ficha`. Es un objeto libre a propósito: los datos que
     * importan de un lead los define cada negocio (una clínica querrá
     * "tratamiento", una constructora "metros"), y cablearlos como columnas
     * obligaría a migrar el CRM cada vez que alguien cambia su cuestionario.
     * Merge campo a campo; `null` explícito borra la clave.
     */
    ficha: jsonb("ficha").$type<Record<string, unknown>>(),
    /**
     * De dónde salió el prospecto. NULL = nadie la capturó, y entonces la API
     * la deduce. Así no hace falta backfill ni marcar en falso los contactos
     * que ya existían.
     */
    source: text("source", {
      enum: ["anuncio", "organico", "referido", "conocido", "otro"],
    }),
    /**
     * 027 — El agente no le responde a esta persona: clientes, miembros,
     * proveedores — gente a la que el dueño quiere atender él mismo.
     *
     * Vive en el CONTACTO y no solo en la conversación porque un contacto
     * importado todavía no tiene conversación (no se crean hilos vacíos), y
     * porque al eliminar una conversación (026) la siguiente nacería con el
     * agente encendido. La conversación lo hereda al crearse
     * (`getOrCreateConversation`); después manda el interruptor de la Bandeja.
     */
    aiPaused: boolean("ai_paused").notNull().default(false),
    archivedAt: timestamp("archived_at"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    // 014: el canal entra en la llave. Sin el, un IGSID que coincidiera con
    // un telefono normalizado mezclaria dos personas en silencio.
    uniqueIndex("contact_org_channel_identity_uq").on(
      t.organizationId,
      t.channel,
      t.waIdentity
    ),
    index("contact_org_wa_user_id_idx").on(t.organizationId, t.waUserId),
    index("contact_org_name_idx").on(t.organizationId, t.name),
    uniqueIndex("contact_org_client_number_uq").on(
      t.organizationId,
      t.clientNumber
    ),
    uniqueIndex("contact_org_reseller_number_uq").on(
      t.organizationId,
      t.resellerNumber
    ),
  ]
);

/** Números de cliente liberados al eliminar un contacto completo. */
export const recycledContactNumber = mysqlTable(
  "recycled_contact_number",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    clientNumber: integer("client_number").notNull(),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("recycled_contact_number_org_number_uq").on(
      t.organizationId,
      t.clientNumber
    ),
    index("recycled_contact_number_org_created_idx").on(
      t.organizationId,
      t.createdAt
    ),
  ]
);

export const pipelineStage = mysqlTable(
  "pipeline_stage",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    /** open = etapa normal · won / lost = anclas no borrables */
    kind: text("kind", { enum: ["open", "won", "lost"] })
      .notNull()
      .default("open"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [index("stage_org_pos_idx").on(t.organizationId, t.position)]
);

export const lead = mysqlTable(
  "lead",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    contactId: text("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    stageId: text("stage_id")
      .notNull()
      .references(() => pipelineStage.id),
    position: integer("position").notNull().default(0),
    /**
     * Monto de la negociación en CENTAVOS ENTEROS. NULL = nadie lo capturó, que
     * no es lo mismo que cero: un trato sin monto no vale $0, simplemente no se
     * sabe, y el tablero lo dice con palabras en vez de sumar un cero.
     */
    amountCents: integer("amount_cents"),
    /** Moneda del monto; la del negocio al capturarlo (Ajustes → Marca). */
    currency: text("currency"),
    /**
     * Prioridad de cierre. NULL = nadie la ha decidido, que NO es lo mismo que
     * "media": nada la escribe automáticamente, así que el dueño puede confiar
     * en que lo que ve es lo que él puso.
     */
    priority: text("priority", { enum: ["alta", "media", "baja"] }),
    priorityUpdatedAt: timestamp("priority_updated_at"),
    lastActivityAt: timestamp("last_activity_at"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("lead_contact_uq").on(t.contactId),
    index("lead_org_stage_idx").on(t.organizationId, t.stageId, t.position),
  ]
);

/**
 * Bitácora de movimientos de etapa: append-only. Nada se actualiza ni se borra;
 * corregir un dato es agregar un movimiento nuevo.
 *
 * Es el cimiento de todo lo histórico: sin ella el CRM solo sabe dónde está
 * cada lead HOY, y "¿cuánto cerré en julio?" no tiene respuesta.
 *
 * Regla dura: la ÚNICA puerta que escribe aquí —y que escribe `lead.stage_id`—
 * es `src/server/leads/stage-history.ts`. Un unit test de vigilancia falla si
 * aparece otra escritura, porque un camino que mueva el lead sin registrar el
 * evento no truena: solo hace que las gráficas mientan meses después.
 */
export const leadStageEvent = mysqlTable(
  "lead_stage_event",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    leadId: text("lead_id")
      .notNull()
      .references(() => lead.id, { onDelete: "cascade" }),
    /** Denormalizado a propósito: casi toda agregación cruza con el contacto,
     *  y el join extra se pagaría en cada consulta. */
    contactId: text("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    /** NULL = el lead nació en `toStage` (evento de creación). */
    fromStageId: text("from_stage_id").references(() => pipelineStage.id, {
      onDelete: "set null",
    }),
    fromStageName: text("from_stage_name"),
    toStageId: text("to_stage_id").references(() => pipelineStage.id, {
      onDelete: "set null",
    }),
    /** Snapshots: sobreviven al renombre y al borrado de la etapa, para que
     *  reorganizar el tablero de hoy no reescriba el embudo del pasado. */
    toStageName: text("to_stage_name").notNull(),
    toStageKind: text("to_stage_kind", { enum: ["open", "won", "lost"] })
      .notNull()
      .default("open"),
    /** Cuándo PASÓ (no cuándo se registró). */
    occurredAt: timestamp("occurred_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    /** NULL = no lo movió una persona (bot, sistema, migración). */
    actorUserId: text("actor_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    source: text("source", {
      enum: ["dueno", "bot", "sistema", "migracion"],
    })
      .notNull()
      .default("dueno"),
    /** true = fecha SEMBRADA en la migración, no observada. Cuenta para los
     *  totales pero jamás para promedios de tiempo. */
    approximate: boolean("approximate").notNull().default(false),
    lossReason: text("loss_reason", {
      enum: [
        "precio",
        "no_es_perfil",
        "sin_presupuesto",
        "eligio_otro",
        "nunca_contesto",
        "otro",
      ],
    }),
    lossNote: text("loss_note"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index("lse_org_occurred_idx").on(t.organizationId, t.occurredAt),
    index("lse_lead_occurred_idx").on(t.leadId, t.occurredAt),
    index("lse_org_kind_occurred_idx").on(
      t.organizationId,
      t.toStageKind,
      t.occurredAt
    ),
    // Perder un trato sin motivo es imposible a nivel de BASE, no por
    // disciplina de cada ruta. La excepción es la siembra de la migración: no
    // puede inventar un motivo que nadie capturó.
    check(
      "lse_loss_reason_ck",
      sql`${t.toStageKind} <> 'lost' OR ${t.approximate} = true OR ${t.lossReason} IS NOT NULL`
    ),
  ]
);

export const conversation = mysqlTable(
  "conversation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    contactId: text("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    /** Línea QR por la que entró el hilo; se valida en la app. MariaDB no
     * permite ON DELETE SET NULL en una FK usada por la clave generada única. */
    whatsappWebAccountId: text("whatsapp_web_account_id"),
    /** Conversación del Laboratorio: jamás toca la API de WhatsApp. */
    isTest: boolean("is_test").notNull().default(false),
    /**
     * 014: canal de la conversacion. Denormalizado del contacto a proposito:
     * el ruteo de salida y el filtro de la bandeja lo leen en cada mensaje.
     */
    channel: text("channel", { enum: ["whatsapp", "instagram", "messenger", "tiktok"] })
      .notNull()
      .default("whatsapp"),
    /**
     * 014: identificador del hilo en la plataforma de origen. Zernio entrega
     * un conversationId opaco ("no asumas su formato") que hace falta para
     * responder; WhatsApp no lo necesita y queda null.
     */
    channelThreadRef: text("channel_thread_ref"),
    aiEnabled: boolean("ai_enabled").notNull().default(true),
    aiControlVersion: integer("ai_control_version").notNull().default(0),
    /** Reanudación explícita por el operador; no reproduce la cola global. */
    aiResumedAt: timestamp("ai_resumed_at"),
    handoffAt: timestamp("handoff_at"),
    handoffReason: text("handoff_reason", {
      // 008: manual_reply = el dueño respondió desde la app del teléfono.
      // hostilidad = el lead se puso agresivo y el agente se retiró.
      enum: [
        "cliente",
        "modelo",
        "error",
        "ventana",
        "hostilidad",
        "manual_reply",
        "soporte",
        "renovacion",
        "sin_respuesta",
      ],
    }),
    /** Último mensaje entrante que el operador marcó atendido en la cola. */
    attentionReviewedMessageId: varchar("attention_reviewed_message_id", { length: 191 }),
    /** Ocultamiento compartido en la Bandeja; no archiva ni elimina el hilo. */
    hiddenAt: timestamp("hidden_at"),
    lastInboundAt: timestamp("last_inbound_at"),
    lastMessageAt: timestamp("last_message_at"),
    realConversationKey: varchar("real_conversation_key", { length: 191 })
      .generatedAlwaysAs(
        sql`CASE WHEN is_test = 0 THEN CONCAT(organization_id, ':', contact_id, ':', COALESCE(whatsapp_web_account_id, '')) ELSE NULL END`,
        { mode: "stored" }
      ),
    unreadCount: integer("unread_count").notNull().default(0),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    // La columna generada es NULL en pruebas, que permite hilos ilimitados
    // mientras mantiene la unicidad de conversaciones reales en MariaDB.
    uniqueIndex("conversation_org_contact_real_uq").on(t.realConversationKey),
    index("conversation_org_last_idx").on(t.organizationId, t.lastMessageAt),
  ]
);

/** 042 — Etiquetas internas reutilizables para ordenar conversaciones. */
export const conversationTag = mysqlTable(
  "conversation_tag",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 32 }).notNull(),
    /** Clave normalizada para unicidad independiente de mayúsculas/espacios. */
    nameKey: varchar("name_key", { length: 32 }).notNull(),
    color: text("color", {
      enum: ["blue", "green", "amber", "red", "violet", "gray"],
    }).notNull(),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("conversation_tag_org_name_uq").on(t.organizationId, t.nameKey),
    index("conversation_tag_org_created_idx").on(t.organizationId, t.createdAt),
  ]
);

/** Relación N:M: una etiqueta por conversación, nunca heredada por contacto. */
export const conversationTagAssignment = mysqlTable(
  "conversation_tag_assignment",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => conversationTag.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("conversation_tag_assignment_org_conv_tag_uq").on(
      t.organizationId,
      t.conversationId,
      t.tagId
    ),
    index("conversation_tag_assignment_org_conv_idx").on(
      t.organizationId,
      t.conversationId
    ),
    index("conversation_tag_assignment_org_tag_idx").on(
      t.organizationId,
      t.tagId
    ),
  ]
);

/** 058 — Programación idempotente de recordatorios para ventas del CRM. */
export const saleReminder = mysqlTable(
  "sale_reminder",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    /** Línea de WhatsApp Web que recibió el chat al confirmar la venta. */
    sourceWhatsappWebAccountId: text("source_whatsapp_web_account_id"),
    /** Línea de Cloud API que recibió el chat al confirmar la venta. */
    sourcePhoneNumberId: text("source_phone_number_id"),
    orderId: integer("order_id").notNull(),
    orderCode: text("order_code").notNull(),
    subscriptionId: integer("subscription_id").notNull(),
    accountId: integer("account_id").notNull(),
    platformPriceId: integer("platform_price_id").notNull(),
    platformName: text("platform_name").notNull(),
    durationDays: integer("duration_days").notNull(),
    soldOn: mysqlDate("sold_on", { mode: "string" }).notNull(),
    expiresOn: mysqlDate("expires_on", { mode: "string" }).notNull(),
    remindOn: mysqlDate("remind_on", { mode: "string" }).notNull(),
    status: text("status", {
      enum: ["pending", "sending", "sent", "needs_review", "skipped"],
    })
      .notNull()
      .default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at"),
    leaseUntil: timestamp("lease_until"),
    attemptedAt: timestamp("attempted_at"),
    sentAt: timestamp("sent_at"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("sale_reminder_org_subscription_uq").on(
      t.organizationId,
      t.subscriptionId
    ),
    index("sale_reminder_org_status_date_idx").on(
      t.organizationId,
      t.status,
      t.remindOn,
      t.nextAttemptAt
    ),
    index("sale_reminder_org_conv_date_idx").on(
      t.organizationId,
      t.conversationId,
      t.expiresOn
    ),
  ]
);

/** Resumen de cada venta confirmada en la API de Streaming Box. */
export const streamingBoxSale = mysqlTable(
  "streaming_box_sale",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id").references(() => conversation.id, {
      onDelete: "set null",
    }),
    orderId: integer("order_id").notNull(),
    orderCode: text("order_code").notNull(),
    /** Centavos de la moneda que devolvió Streaming Box. */
    totalCents: integer("total_cents").notNull(),
    currency: text("currency").notNull(),
    soldAt: timestamp("sold_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("streaming_box_sale_org_order_uq").on(t.organizationId, t.orderId),
    index("streaming_box_sale_org_sold_idx").on(t.organizationId, t.soldAt),
  ]
);

/** Operación reanudable de venta/renovación de Streaming Box iniciada desde el CRM. */
export const streamingBoxSalesOperation = mysqlTable(
  "streaming_box_sales_operation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id").references(() => conversation.id, {
      onDelete: "set null",
    }),
    operationType: text("operation_type", { enum: ["sale", "renewal"] }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
    requestHash: varchar("request_hash", { length: 64 }).notNull(),
    requestJson: jsonb("request_json").notNull(),
    status: text("status", {
      enum: [
        "requested",
        "external_charged",
        "sending",
        "delivery_unknown",
        "message_sent",
        "recorded",
        "needs_review",
        "failed",
      ],
    }).notNull().default("requested"),
    externalOrderId: integer("external_order_id"),
    externalOrderCode: text("external_order_code"),
    resultJson: jsonb("result_json"),
    deliveryPayload: jsonb("delivery_payload").$type<{
      cipher: string;
      iv: string;
      tag: string;
    } | null>(),
    correlatedMessageId: text("correlated_message_id"),
    leaseUntil: timestamp("lease_until"),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("streaming_box_sales_operation_org_key_uq").on(t.organizationId, t.idempotencyKey),
    index("streaming_box_sales_operation_org_status_idx").on(t.organizationId, t.status, t.updatedAt),
    index("streaming_box_sales_operation_org_conversation_idx").on(t.organizationId, t.conversationId, t.createdAt),
  ]
);

/** 058 — Token FCM cifrado; nunca se almacena ni devuelve en claro. */
export const pushDevice = mysqlTable(
  "push_device",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    lastSeenAt: timestamp("last_seen_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("push_device_token_hash_uq").on(t.tokenHash),
    index("push_device_org_user_enabled_idx").on(
      t.organizationId,
      t.userId,
      t.enabled
    ),
  ]
);

export const message = mysqlTable(
  "message",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    /** 053 — Referencia local opcional; el snapshot mantiene la cita visible al borrar el padre. */
    replyToMessageId: text("reply_to_message_id").references(
      (): AnyMySqlColumn => message.id,
      { onDelete: "set null" }
    ),
    replyToWaMessageId: text("reply_to_wa_message_id"),
    replyToText: text("reply_to_text"),
    replyToSenderName: text("reply_to_sender_name"),
    replyToType: text("reply_to_type"),
    editedAt: timestamp("edited_at"),
    /** ID de WhatsApp — UNIQUE (idempotencia). Nullable en salientes de prueba. */
    waMessageId: text("wa_message_id").unique(),
    /** 043: participante que escribió en un grupo; no altera el cuerpo del mensaje. */
    senderName: text("sender_name"),
    direction: text("direction", { enum: ["in", "out"] }).notNull(),
    type: text("type").notNull().default("text"),
    text: text("text"),
    status: text("status", {
      enum: ["pending", "sent", "delivered", "read", "failed"],
    })
      .notNull()
      .default("pending"),
    error: text("error"),
    aiGenerated: boolean("ai_generated").notNull().default(false),
    /**
     * 008 — Origen del saliente: IA (bot), operador del CRM, manual desde la
     * app de WhatsApp Business del teléfono (echo), o plantilla. En entrantes
     * queda el default y la UI lo ignora.
     */
    origin: text("origin", {
      enum: ["ai", "operator", "manual", "template", "automation"],
    })
      .notNull()
      .default("operator"),
    /** 008 — Adjunto del mensaje (imagen, doc, ubicación…), si lo hay. */
    mediaAssetId: text("media_asset_id").references(() => mediaAsset.id, {
      onDelete: "set null",
    }),
    /** Correlación para impedir reenvíos de la misma entrega de venta. */
    saleOperationId: text("sale_operation_id"),
    /** El turno del agente que originó esta respuesta, para su watchdog. */
    dispatchId: text("dispatch_id"),
    waTimestamp: timestamp("wa_timestamp"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index("message_org_conv_idx").on(
      t.organizationId,
      t.conversationId,
      t.createdAt
    ),
    // Lectura incremental del día anterior; `wa_timestamp` evita volver a
    // analizar mensajes históricos que WhatsApp sincronice hoy.
    index("message_org_created_idx").on(t.organizationId, t.createdAt),
    index("message_org_wa_ts_idx").on(t.organizationId, t.waTimestamp),
    uniqueIndex("message_org_sale_operation_uq").on(t.organizationId, t.saleOperationId),
    index("message_org_dispatch_idx").on(t.organizationId, t.dispatchId),
  ]
);

/**
 * 008 — Adjuntos: archivo (imagen/video/audio/documento/sticker) copiado al
 * volumen local (`MEDIA_DIR`) o contenido estructurado (location/contacts) en
 * `payload`. Meta expira sus archivos (~30 días): el disco propio es la
 * fuente durable (constitución II: sin S3/R2).
 */
export const mediaAsset = mysqlTable(
  "media_asset",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: text("kind", {
      enum: [
        "image",
        "video",
        "audio",
        "document",
        "sticker",
        "location",
        "contacts",
      ],
    }).notNull(),
    /** media id de Graph (entrantes/salientes subidos); NULL en location/contacts. */
    waMediaId: text("wa_media_id"),
    mimeType: text("mime_type"),
    fileName: text("file_name"),
    fileSize: integer("file_size"),
    caption: text("caption"),
    /** location {latitude, longitude, name?, address?} o contacts (subset). */
    payload: jsonb("payload"),
    /** Ruta relativa dentro de MEDIA_DIR; NULL si aún no descargado o no aplica. */
    storagePath: text("storage_path"),
    fetchStatus: text("fetch_status", {
      enum: ["available", "pending", "failed"],
    })
      .notNull()
      .default("pending"),
    fetchError: text("fetch_error"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index("media_asset_org_idx").on(t.organizationId, t.createdAt),
    index("media_asset_wa_media_idx").on(t.waMediaId),
  ]
);

export const metaCredentials = mysqlTable(
  "meta_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    wabaId: text("waba_id").notNull(),
    phoneNumberId: text("phone_number_id").notNull(),
    displayPhoneNumber: text("display_phone_number"),
    verifiedName: text("verified_name"),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    status: text("status", { enum: ["connected", "reconnect_required"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("meta_credentials_org_uq").on(t.organizationId),
    // El webhook enruta por phone_number_id: debe ser único en la instancia.
    uniqueIndex("meta_credentials_phone_uq").on(t.phoneNumberId),
  ]
);

/**
 * 014 - Credenciales del canal de Instagram. Tabla explicita (no un jsonb
 * generico) porque unas credenciales tienen forma fija y conocida: asi
 * conservan tipado e indices. El token se cifra con los mismos helpers que el
 * de WhatsApp; un segundo mecanismo de cifrado seria un segundo mecanismo que
 * auditar.
 */
export const instagramCredentials = mysqlTable(
  "instagram_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** De donde vienen los mensajes: API unificada o app propia de Meta. */
    source: text("source", { enum: ["zernio", "meta"] }).notNull(),
    /** IG_ID del perfil profesional: por el enruta el webhook. */
    igUserId: text("ig_user_id").notNull(),
    /** Zernio: accountId de la cuenta conectada. Meta directo: null. */
    accountRef: text("account_ref"),
    username: text("username"),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    /**
     * 030 — Obsoleta: el secreto iba en claro. Nada la escribe; el arranque
     * la cifra en las columnas de abajo y la deja en nulo. Se quita en una
     * versión mayor (spec 030, D6).
     */
    webhookSecret: text("webhook_secret"),
    /** 030 — Secreto HMAC de las entregas de Zernio, cifrado como el token. */
    webhookSecretCipher: text("webhook_secret_cipher"),
    webhookSecretIv: text("webhook_secret_iv"),
    webhookSecretTag: text("webhook_secret_tag"),
    status: text("status", { enum: ["connected", "reconnect_required"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("instagram_credentials_org_uq").on(t.organizationId),
    uniqueIndex("instagram_credentials_ig_user_uq").on(t.igUserId),
    index("instagram_credentials_account_ref_idx").on(t.accountRef),
  ]
);

/**
 * 017 — Credenciales del canal de Messenger: la página de Facebook y su token
 * de acceso, cifrado con el mismo AES-256-GCM que los demás. Tabla propia y
 * explícita, como la de Instagram: unas credenciales tienen forma fija y
 * conocida, y esconderlas en un jsonb perdería el tipado y los índices.
 */
export const messengerCredentials = mysqlTable(
  "messenger_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** De donde vienen los mensajes: API unificada o app propia de Meta. */
    source: text("source", { enum: ["zernio", "meta"] })
      .notNull()
      .default("meta"),
    /**
     * ID de la página de Facebook: por él enruta el webhook de Meta
     * (`entry[].id`). En modo Zernio puede no conocerse — ahí enruta
     * `account_ref` — así que es opcional.
     */
    pageId: text("page_id"),
    pageName: text("page_name"),
    /** Zernio: accountId de la cuenta conectada. Meta directo: null. */
    accountRef: text("account_ref"),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    /**
     * 030 — Obsoleta: el secreto iba en claro. Nada la escribe; el arranque
     * la cifra en las columnas de abajo y la deja en nulo. Se quita en una
     * versión mayor (spec 030, D6).
     */
    webhookSecret: text("webhook_secret"),
    /** 030 — Secreto HMAC de las entregas de Zernio, cifrado como el token. */
    webhookSecretCipher: text("webhook_secret_cipher"),
    webhookSecretIv: text("webhook_secret_iv"),
    webhookSecretTag: text("webhook_secret_tag"),
    status: text("status", { enum: ["connected", "reconnect_required"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("messenger_credentials_org_uq").on(t.organizationId),
    uniqueIndex("messenger_credentials_page_uq").on(t.pageId),
    index("messenger_credentials_account_ref_idx").on(t.accountRef),
  ]
);

/**
 * 022 — Credenciales del canal de TikTok.
 *
 * TikTok no abre su API de mensajes a una app propia como hace Meta: llega por
 * la API unificada de Zernio. `source` existe, con un solo valor, para que una
 * fuente futura no pida otra migración (mismo patrón que
 * `messenger_credentials`).
 */
export const tiktokCredentials = mysqlTable(
  "tiktok_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    source: text("source", { enum: ["zernio"] }).notNull().default("zernio"),
    /** `accountId` de la cuenta en Zernio: por él enruta el webhook. */
    accountRef: text("account_ref").notNull(),
    /** Usuario de TikTok, solo para enseñarlo en Ajustes. */
    username: text("username"),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    /**
     * 030 — Obsoleta: el secreto iba en claro. Nada la escribe; el arranque
     * la cifra en las columnas de abajo y la deja en nulo. Se quita en una
     * versión mayor (spec 030, D6).
     */
    webhookSecret: text("webhook_secret"),
    /** 030 — Secreto HMAC de las entregas de Zernio, cifrado como el token. */
    webhookSecretCipher: text("webhook_secret_cipher"),
    webhookSecretIv: text("webhook_secret_iv"),
    webhookSecretTag: text("webhook_secret_tag"),
    status: text("status", { enum: ["connected", "reconnect_required"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("tiktok_credentials_org_uq").on(t.organizationId),
    uniqueIndex("tiktok_credentials_account_ref_uq").on(t.accountRef),
  ]
);

export const commercialPlatform = mysqlTable("commercial_platform", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  shortcut: varchar("shortcut", { length: 40 }).notNull(),
  aliases: jsonb("aliases").$type<string[]>().notNull(),
  priceCop: integer("price_cop").notNull(),
  durationDays: integer("duration_days").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  stockAvailable: boolean("stock_available").notNull().default(false),
  createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [uniqueIndex("commercial_platform_org_shortcut_uq").on(t.organizationId, t.shortcut)]);

export const agentProfile = mysqlTable(
  "agent_profile",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(false),
    name: text("name").notNull().default("Irene"),
    tone: text("tone"),
    instructions: text("instructions"),
    escalationRules: text("escalation_rules"),
    greeting: text("greeting"),
    /** 034 — El rol del agente (`src/lib/agent-roles.ts`). */
    role: text("role").notNull().default("calificador"),
    /**
     * 034 — Las herramientas encendidas, por clave del catálogo. `null` =
     * todas: lo que tiene una instalación que actualiza.
     */
    tools: jsonb("tools").$type<string[]>(),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [uniqueIndex("agent_profile_org_uq").on(t.organizationId)]
);

export const kbEntry = mysqlTable(
  "kb_entry",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["qa", "block"] }).notNull(),
    question: text("question"),
    answer: text("answer"),
    content: text("content"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [index("kb_org_idx").on(t.organizationId)]
);

export const template = mysqlTable(
  "template",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    language: text("language").notNull(),
    category: text("category").notNull(),
    body: text("body").notNull(),
    status: text("status", {
      enum: ["draft", "pending", "approved", "rejected"],
    })
      .notNull()
      .default("draft"),
    rejectionReason: text("rejection_reason"),
    waTemplateId: text("wa_template_id"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("template_org_name_lang_uq").on(
      t.organizationId,
      t.name,
      t.language
    ),
  ]
);

/** Respuestas rápidas locales: no son plantillas de WhatsApp/Meta. */
export const quickReply = mysqlTable(
  "quick_reply",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    shortcut: text("shortcut").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("quick_reply_org_shortcut_uq").on(
      t.organizationId,
      t.shortcut
    ),
    index("quick_reply_org_created_idx").on(t.organizationId, t.createdAt),
  ]
);

/** Análisis diario incremental de chats individuales con intervención humana. */
export const conversationLearningRun = mysqlTable(
  "conversation_learning_run",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Fecha civil de America/Bogota, clave de idempotencia del proceso. */
    localDate: varchar("local_date", { length: 10 }).notNull(),
    status: text("status", { enum: ["running", "done", "failed"] })
      .notNull()
      .default("running"),
    eligibleConversations: integer("eligible_conversations").notNull().default(0),
    analyzedConversations: integer("analyzed_conversations").notNull().default(0),
    proposedRules: integer("proposed_rules").notNull().default(0),
    summary: text("summary"),
    error: text("error"),
    startedAt: timestamp("started_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    finishedAt: timestamp("finished_at"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("conversation_learning_org_day_uq").on(t.organizationId, t.localDate),
    index("conversation_learning_org_started_idx").on(t.organizationId, t.startedAt),
  ]
);

/** Una propuesta solo cambia el comportamiento comercial después de aprobarse. */
export const conversationLearningRule = mysqlTable(
  "conversation_learning_rule",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    runId: text("run_id")
      .notNull(),
    status: text("status", { enum: ["pending", "approved", "rejected"] })
      .notNull()
      .default("pending"),
    action: text("action", { enum: ["handoff", "quick_reply"] }).notNull(),
    triggerPhrases: jsonb("trigger_phrases").$type<string[]>().notNull(),
    quickReplyShortcut: text("quick_reply_shortcut"),
    explanation: text("explanation").notNull(),
    /** Evidencia redactada; no guarda IDs, nombres, teléfonos ni transcripciones. */
    examples: jsonb("examples")
      .$type<Array<{ customer: string; owner: string }>>()
      .notNull(),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index("conversation_learning_rule_org_status_idx").on(t.organizationId, t.status),
    index("conversation_learning_rule_run_idx").on(t.runId),
    foreignKey({
      name: "conversation_learning_rule_run_fk",
      columns: [t.runId],
      foreignColumns: [conversationLearningRun.id],
    }).onDelete("cascade"),
  ]
);

/** Asociación de soporte externo y entrega única al chat; sin credenciales. */
export const streamingBoxSupportDelivery = mysqlTable(
  "streaming_box_support_delivery",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    conversationId: text("conversation_id").notNull(),
    ticketId: integer("ticket_id").notNull(),
    subscriptionId: integer("subscription_id").notNull(),
    status: text("status", { enum: ["registered", "sending", "sent", "failed", "needs_review"] }).notNull().default("registered"),
    newAccountId: integer("new_account_id"),
    messageId: text("message_id"),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("support_delivery_org_ticket_uq").on(t.organizationId, t.ticketId),
    index("support_delivery_org_chat_idx").on(t.organizationId, t.conversationId),
    foreignKey({ name: "support_delivery_org_fk", columns: [t.organizationId], foreignColumns: [organization.id] }).onDelete("cascade"),
    foreignKey({ name: "support_delivery_chat_fk", columns: [t.conversationId], foreignColumns: [conversation.id] }).onDelete("cascade"),
  ]
);

/** Credencial cifrada y activación de consulta automática de códigos Netflix. */
export const streamingBoxCodeAutomation = mysqlTable(
  "streaming_box_code_automation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(false),
    email: text("email").notNull(),
    passwordCipher: text("password_cipher").notNull(),
    passwordIv: text("password_iv").notNull(),
    passwordTag: text("password_tag").notNull(),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [uniqueIndex("streaming_box_code_automation_org_uq").on(t.organizationId)]
);

/** Idempotencia temporal por mensaje entrante; nunca guarda el código OTP. */
export const streamingBoxCodeRequest = mysqlTable(
  "streaming_box_code_request",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    inboundMessageId: text("inbound_message_id").notNull(),
    subscriptionId: integer("subscription_id").notNull(),
    status: text("status", { enum: ["requesting", "sent", "failed"] })
      .notNull()
      .default("requesting"),
    messageId: text("message_id"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("streaming_box_code_request_org_inbound_uq").on(t.organizationId, t.inboundMessageId),
    index("streaming_box_code_request_org_chat_sub_idx").on(t.organizationId, t.conversationId, t.subscriptionId, t.createdAt),
    foreignKey({ name: "streaming_box_code_request_chat_fk", columns: [t.conversationId], foreignColumns: [conversation.id] }).onDelete("cascade"),
  ]
);

/** Candado atómico por chat/suscripción para no pedir códigos repetidos. */
export const streamingBoxCodeCooldown = mysqlTable(
  "streaming_box_code_cooldown",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    subscriptionId: integer("subscription_id").notNull(),
    requestId: text("request_id").notNull(),
    requestedAt: timestamp("requested_at").notNull(),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("streaming_box_code_cooldown_org_sub_uq").on(t.organizationId, t.subscriptionId),
    foreignKey({ name: "streaming_box_code_cooldown_chat_fk", columns: [t.conversationId], foreignColumns: [conversation.id] }).onDelete("cascade"),
  ]
);

/** Límite de una solicitud automática de código por pedido durante 30 días. */
export const streamingBoxCodeOrderCooldown = mysqlTable(
  "streaming_box_code_order_cooldown",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    orderId: integer("order_id").notNull(),
    requestId: text("request_id").notNull(),
    requestedAt: timestamp("requested_at").notNull(),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("streaming_box_code_order_cooldown_org_order_uq").on(t.organizationId, t.orderId),
  ]
);

export const agentTestRun = mysqlTable(
  "agent_test_run",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["running", "done", "failed"] })
      .notNull()
      .default("running"),
    score: integer("score"),
    error: text("error"),
    startedAt: timestamp("started_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    finishedAt: timestamp("finished_at"),
    activeOrganizationId: varchar("active_organization_id", { length: 191 })
      .generatedAlwaysAs(
        sql`CASE WHEN status = 'running' THEN organization_id ELSE NULL END`,
        { mode: "stored" }
      ),
  },
  (t) => [
    // La columna generada es NULL en corridas terminadas; una sola activa por org.
    uniqueIndex("test_run_org_running_uq").on(t.activeOrganizationId),
    index("test_run_org_idx").on(t.organizationId, t.startedAt),
  ]
);

/* ============================================================
 * 015 — Motor de agenda (detrás de la bandera AGENDA)
 *
 * Las tablas se crean SIEMPRE, encendida o apagada la bandera: una tabla
 * vacía es inerte, y a cambio todas las instancias del mundo comparten la
 * misma estructura y la misma cadena de migraciones (ADR-001).
 * ============================================================ */

/** Configuración de la agenda del negocio: una fila por organización. */
export const calendarSettings = mysqlTable(
  "calendar_settings",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** `{"mon":[{"start":"09:00","end":"18:00"}]}` — hora de PARED, no UTC. */
    weeklyHours: jsonb("weekly_hours").notNull(),
    slotMinutes: integer("slot_minutes").notNull().default(30),
    bufferMinutes: integer("buffer_minutes").notNull().default(0),
    minNoticeHours: integer("min_notice_hours").notNull().default(2),
    maxDaysAhead: integer("max_days_ahead").notNull().default(7),
    timezone: text("timezone").notNull().default("America/Mexico_City"),
    /**
     * Cómo se entrega la reunión. `enlace-fijo` no habla con nadie: es el
     * default y la razón de que encender la agenda no exija terceros.
     * Un fork agrega el suyo al catálogo del código sin tocar esta columna.
     */
    connector: text("connector").notNull().default("enlace-fijo"),
    /** Sala fija del conector `enlace-fijo`; null ⇒ citas sin link. */
    meetingLink: text("meeting_link"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [uniqueIndex("calendar_settings_org_uq").on(t.organizationId)]
);

/**
 * La cita. Una sola tabla para sesiones y bloqueos manuales: un bloqueo es
 * una cita sin contacto que ocupa agenda igual.
 */
export const booking = mysqlTable(
  "booking",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["session", "block"] })
      .notNull()
      .default("session"),
    status: text("status", {
      enum: ["agendada", "realizada", "no_show", "cancelada"],
    })
      .notNull()
      .default("agendada"),
    source: text("source", { enum: ["manual", "ai"] })
      .notNull()
      .default("manual"),
    contactId: text("contact_id").references(() => contact.id, {
      onDelete: "cascade",
    }),
    conversationId: text("conversation_id").references(() => conversation.id, {
      onDelete: "set null",
    }),
    leadId: text("lead_id").references(() => lead.id, { onDelete: "set null" }),
    /** Instante UTC. El horario semanal es de pared; esto ya está resuelto. */
    scheduledAt: timestamp("scheduled_at").notNull(),
    /** Capturada al crear: cambiar la configuración no reescribe el pasado. */
    durationMinutes: integer("duration_minutes").notNull(),
    /**
     * Con qué conector nació la ENTREGA. Reprogramar y cancelar hablan con
     * ESTE, no con el activo: si el negocio cambia de proveedor, las citas ya
     * confirmadas siguen viviendo donde se crearon.
     */
    connector: text("connector"),
    /** Id de la reunión/evento en el proveedor; null en `enlace-fijo`. */
    externalRef: text("external_ref"),
    /**
     * El link que se le dio al cliente. Se COPIA, no se lee de la
     * configuración: la cita es un hecho histórico, no una vista del presente.
     */
    meetingLink: text("meeting_link"),
    /**
     * El proveedor falló al crear la reunión. La cita existe igual —un tercero
     * caído no cuesta la conversión— y el operador reintenta desde "Citas".
     */
    linkPending: boolean("link_pending").notNull().default(false),
    /** Conversación del Laboratorio: jamás llama a un conector real. */
    isTest: boolean("is_test").notNull().default(false),
    activeSlotAt: timestamp("active_slot_at").generatedAlwaysAs(
      sql`CASE WHEN status IN ('agendada','realizada') AND is_test = 0 THEN scheduled_at ELSE NULL END`,
      { mode: "stored" }
    ),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index("booking_org_when_idx").on(t.organizationId, t.scheduledAt),
    index("booking_org_status_idx").on(t.organizationId, t.status),
    /**
     * Anti doble-booking ATÓMICO. La re-validación al confirmar deja una
     * ventana entre leer y escribir; esto la cierra en la BASE: dos
     * confirmaciones simultáneas del mismo instante no pueden ganar las dos, y
     * la perdedora recibe un 23505 que el servicio traduce a `slot_taken` con
     * alternativas frescas. Las citas de prueba quedan fuera: no consumen la
     * agenda real.
     */
    uniqueIndex("booking_org_active_slot_uq").on(t.organizationId, t.activeSlotAt),
  ]
);

/**
 * La memoria de lo ofrecido. Es lo que hace verificable el requisito
 * innegociable: sin fila aquí, no hay reserva.
 *
 * Vive en el CRM y no en quien conduce la conversación porque Vocero promete
 * "conecta TU propio cerebro": con la garantía del lado del cliente, cualquier
 * cerebro podría reservar un instante que jamás se ofreció y el CRM lo
 * aceptaría.
 */
export const offeredSlot = mysqlTable(
  "offered_slot",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    startUtc: timestamp("start_utc").notNull(),
    /** La etiqueta EXACTA que se le mostró al cliente. */
    label: text("label").notNull(),
    offeredAt: timestamp("offered_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [index("offered_slot_conv_idx").on(t.conversationId, t.startUtc)]
);

/**
 * Credenciales del conector Zoom (app Server-to-Server del propio negocio).
 * Tabla explícita como las de WhatsApp e Instagram: unas credenciales tienen
 * forma fija y conocida, y así conservan tipado e índices. El secreto se cifra
 * con los mismos helpers; un segundo mecanismo sería otro que auditar.
 */
export const zoomCredentials = mysqlTable(
  "zoom_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    clientId: text("client_id").notNull(),
    secretCipher: text("secret_cipher").notNull(),
    secretIv: text("secret_iv").notNull(),
    secretTag: text("secret_tag").notNull(),
    /** `error` SE ESCRIBE cuando el proveedor rechaza la autenticación. */
    status: text("status", { enum: ["connected", "error"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [uniqueIndex("zoom_credentials_org_uq").on(t.organizationId)]
);

/**
 * Credenciales del conector Google (Calendar + Meet), de la app de Google
 * Cloud del propio negocio. DOS secretos cifrados: el client secret y el
 * refresh token pegado una sola vez.
 */
export const googleCredentials = mysqlTable(
  "google_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    clientSecretCipher: text("client_secret_cipher").notNull(),
    clientSecretIv: text("client_secret_iv").notNull(),
    clientSecretTag: text("client_secret_tag").notNull(),
    refreshTokenCipher: text("refresh_token_cipher").notNull(),
    refreshTokenIv: text("refresh_token_iv").notNull(),
    refreshTokenTag: text("refresh_token_tag").notNull(),
    calendarId: text("calendar_id").notNull().default("primary"),
    status: text("status", { enum: ["connected", "error"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [uniqueIndex("google_credentials_org_uq").on(t.organizationId)]
);

export const agentTestCase = mysqlTable(
  "agent_test_case",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    runId: text("run_id")
      .notNull()
      .references(() => agentTestRun.id, { onDelete: "cascade" }),
    persona: text("persona").notNull(),
    conversationId: text("conversation_id").references(() => conversation.id, {
      onDelete: "set null",
    }),
    transcript: jsonb("transcript"),
    veredicto: text("veredicto", { enum: ["verde", "amarillo", "rojo"] }),
    hallazgos: jsonb("hallazgos"),
    status: text("status", {
      enum: ["pending", "running", "done", "judge_failed", "agent_failed"],
    })
      .notNull()
      .default("pending"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [index("test_case_run_idx").on(t.runId)]
);

/* ============================================================
 * 016 — Atribución de anuncios y Conversions API
 * (detrás de la bandera ATRIBUCION)
 * ============================================================ */

/**
 * De qué anuncio vino una conversación. El primer referral gana: el UNIQUE de
 * abajo es lo que vuelve idempotente la captura ante los reintentos de Meta,
 * en vez de un "consulta y luego inserta" que dos webhooks simultáneos
 * ganarían los dos.
 */
export const adAttribution = mysqlTable(
  "ad_attribution",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    contactId: text("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    /**
     * El identificador del clic en el anuncio. Es la llave de TODO: sin él no
     * hay nada que reportarle a Meta. Nullable porque hay referrals sin clid,
     * y porque sin la bandera ATRIBUCION no se guarda (018): el origen del
     * anuncio se ve siempre, el identificador de clic solo si se atribuye.
     */
    ctwaClid: text("ctwa_clid"),
    sourceId: text("source_id"),
    sourceType: text("source_type"),
    sourceUrl: text("source_url"),
    headline: text("headline"),
    body: text("body"),
    mediaType: text("media_type"),
    /**
     * 018 — La imagen del creativo, copiada del CDN de Meta (su URL caduca en
     * días). Compartida por todas las conversaciones del mismo `source_id`: se
     * descarga una vez por anuncio. Borrar el adjunto deja la fila sin imagen,
     * no apuntando a nada.
     */
    imageAssetId: text("image_asset_id").references(() => mediaAsset.id, {
      onDelete: "set null",
    }),
    /**
     * El referral recortado a sus claves conocidas (018: con cotas de tamaño,
     * y sin `ctwa_clid` si la bandera estaba apagada). Es la póliza contra
     * "Meta agregó un campo", y de aquí se vuelve a leer la URL de la imagen
     * cuando hay que reparar la copia.
     */
    raw: jsonb("raw").notNull(),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("ad_attribution_org_conversation_uq").on(
      t.organizationId,
      t.conversationId
    ),
    index("ad_attribution_org_contact_idx").on(t.organizationId, t.contactId),
    // 018 — la imagen ya guardada de un anuncio, y a qué filas asignarla.
    index("ad_attribution_org_source_idx").on(t.organizationId, t.sourceId),
  ]
);

/**
 * Cada intento de reportarle un desenlace a Meta. Las filas `skipped` no son
 * basura: son la respuesta a "¿por qué este lead no aparece en Meta?", que sin
 * ellas se contesta adivinando.
 */
export const conversionEvent = mysqlTable(
  "conversion_event",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    attributionId: text("attribution_id").references(() => adAttribution.id, {
      onDelete: "set null",
    }),
    /** Nombre del catálogo de Meta tal cual (`QualifiedLead`, `Purchase`). */
    eventName: text("event_name").notNull(),
    status: text("status", { enum: ["pending", "sent", "failed", "skipped"] })
      .notNull()
      .default("pending"),
    /** Motivo legible: por qué se omitió, o qué contestó Meta. */
    error: text("error"),
    /**
     * Acuse del envío. Es la única referencia que Meta pide para rastrear un
     * evento de su lado; sin persistirla, un `sent` no se puede reclamar.
     */
    fbTraceId: text("fb_trace_id"),
    sentAt: timestamp("sent_at"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    // El dedup ES este índice: la fila se inserta ANTES de hablar con Meta y
    // con ON CONFLICT DO NOTHING. Dos movimientos simultáneos del mismo lead
    // no pueden mandar dos compras.
    uniqueIndex("conversion_event_org_conv_name_uq").on(
      t.organizationId,
      t.conversationId,
      t.eventName
    ),
    index("conversion_event_org_created_idx").on(
      t.organizationId,
      t.createdAt
    ),
  ]
);

/** Conexión del negocio con su dataset de Meta (token cifrado en reposo). */
export const capiSettings = mysqlTable(
  "capi_settings",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    datasetId: text("dataset_id").notNull(),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    /**
     * Qué etapa significa "lead calificado" PARA ESTE NEGOCIO. Las etapas
     * sembradas de Vocero no incluyen ninguna con ese nombre y cada quien
     * renombra las suyas, así que se elige en vez de adivinarse. NULL = ese
     * evento no se emite. `set null` a propósito: borrar la etapa apaga el
     * evento, no rompe la configuración.
     */
    qualifiedStageId: text("qualified_stage_id").references(
      () => pipelineStage.id,
      { onDelete: "set null" }
    ),
    status: text("status", { enum: ["connected", "error"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [uniqueIndex("capi_settings_org_uq").on(t.organizationId)]
);

/* ============================================================
 * Proveedor de IA (Ajustes → IA)
 * ============================================================ */

/**
 * Credencial del proveedor de IA de la organización (puerto de `ai_credentials`
 * de Vocero Cloud, issue #85). Una fila por organización: proveedor (su
 * `base_url` OpenAI-compatible), modelo y token cifrado con los mismos helpers
 * que el de WhatsApp; hacia fuera solo `token_last4`.
 *
 * `status` lo escribe el adaptador según lo que respondió QUIEN COBRA: 401 →
 * `paused_invalid_token`, 402 → `paused_no_credit`. Un 429 o un 500 no pausan
 * (ver `server/ai/credentials.ts`). Guardar un token nuevo vuelve a `active`.
 *
 * Sin fila, el adaptador cae a las variables `OPENROUTER_*` del entorno
 * (respaldo para instalaciones automatizadas); con fila, la fila manda.
 */
export const aiCredentials = mysqlTable(
  "ai_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Preset de la UI; `base_url` es lo que de verdad identifica al proveedor. */
    provider: text("provider", {
      enum: ["openrouter", "gemini", "meta_muse_spark", "claude_mwapi", "openai_compatible"],
    })
      .notNull()
      .default("openrouter"),
    baseUrl: text("base_url").notNull(),
    model: text("model").notNull(),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    /** Lo ÚNICO del token que puede salir hacia el cliente. */
    tokenLast4: text("token_last4").notNull(),
    status: text("status", {
      enum: ["active", "paused_invalid_token", "paused_no_credit"],
    })
      .notNull()
      .default("active"),
    statusReason: text("status_reason"),
    statusChangedAt: timestamp("status_changed_at"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [uniqueIndex("ai_credentials_org_uq").on(t.organizationId)]
);

/* ============================================================
 * 021 — Despacho al cerebro
 * ============================================================ */

/**
 * El outbox del despachador (spec 021): los turnos que el CRM le empuja a un
 * cerebro externo. El mensaje ya está en `message` antes de que exista una
 * fila aquí: bandeja primero, cerebro después.
 *
 * Misma tabla, columnas y estados que `dispatch` de Vocero Cloud, sin lo que
 * allá es de la plataforma (`brain_generation`, `expires_at`, `brain_kind`,
 * `responded_message_id`).
 */
export const dispatch = mysqlTable(
  "dispatch",
  {
    /** Es el `dispatchId` que viaja al cerebro: la clave de idempotencia. */
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    activeConversationId: varchar("active_conversation_id", { length: 191 })
      .generatedAlwaysAs(
        sql`CASE WHEN status IN ('pendiente', 'en_vuelo') THEN conversation_id ELSE NULL END`,
        { mode: "stored" }
      ),
    status: text("status", {
      enum: [
        "pendiente",
        "en_vuelo",
        "entregado",
        "caducado_a_humano",
        "descartado",
      ],
    })
      .notNull()
      .default("pendiente"),
    /** Reactivación manual: permite al cerebro volver a evaluar mensajes ya leídos. */
    replay: boolean("replay").notNull().default(false),
    /** Raíz estable para agrupar respuestas del turno original y sus reintentos. */
    watchdogRootId: text("watchdog_root_id"),
    /** Entrantes que esta respuesta del cerebro realmente recibió. */
    watchdogMessageIds: jsonb("watchdog_message_ids").$type<string[]>(),
    /** Reintentos por falta de respuesta, solo se incrementa en la raíz. */
    watchdogRetryCount: integer("watchdog_retry_count").notNull().default(0),
    watchdogDueAt: timestamp("watchdog_due_at"),
    watchdogState: text("watchdog_state", {
      enum: ["waiting", "responded", "handed_off", "cancelled"],
    }).notNull().default("cancelled"),
    /** Sube al tomar la fila: distingue a dos dueños de un mismo lease. */
    attempts: integer("attempts").notNull().default(0),
    /**
     * La ventana de agrupado: cada mensaje nuevo de la conversación la empuja
     * hacia adelante. El worker solo toma filas cuyo `not_before` ya venció,
     * así que una ráfaga se junta sola.
     */
    notBefore: timestamp("not_before").notNull().default(sql`CURRENT_TIMESTAMP`),
    firstMessageAt: timestamp("first_message_at").notNull(),
    lastMessageAt: timestamp("last_message_at").notNull(),
    leasedUntil: timestamp("leased_until"),
    /**
     * 025 — Los entrantes que este despacho le DEBE al cerebro: los que lo
     * encolaron o lo extendieron.
     *
     * La ráfaga se delimita por el último saliente, y eso confunde «sin
     * responder» con «sin entregar»: lo que el cliente escribe mientras el
     * cerebro piensa queda DETRÁS de su respuesta. Con los ids anotados, ese
     * mensaje viaja aunque ya haya una respuesta después de él. Nulo en filas
     * anteriores a esta columna, que se comportan como antes.
     */
    messageIds: jsonb("message_ids").$type<string[]>(),
    /** Motivo del último fallo. Nunca el cuerpo firmado ni la llave. */
    lastError: text("last_error"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    /**
     * La pieza central de esta tabla: como máximo UN despacho vivo por
     * conversación. De aquí salen el agrupado de ráfagas y el orden, y
     * sobreviven a que alguien reescriba el worker, porque la garantía la da
     * el índice único de la base y no la lógica.
     */
    uniqueIndex("dispatch_conversation_vivo_uq").on(t.activeConversationId),
    /**
     * La tarjeta «Quién responde» pregunta por el último entregado y el último
     * fallido. Con `updated_at` en el índice esa pregunta cuesta lo mismo con
     * cien filas que con un millón; sin él, cada refresco ordenaba todo el
     * histórico. (En Vocero Cloud es `dispatch_org_status_idx`, sin la tercera
     * columna: este es su superconjunto.)
     */
    index("dispatch_org_status_updated_idx").on(
      t.organizationId,
      t.status,
      t.updatedAt
    ),
    // La consulta del worker: pendientes cuya ventana ya venció.
    index("dispatch_status_notbefore_idx").on(t.status, t.notBefore),
    index("dispatch_watchdog_due_idx").on(t.status, t.watchdogState, t.watchdogDueAt),
  ]
);

/** 062 — Una única intención de saludo por conversación, incluso tras reinicios. */
export const automationEvent = mysqlTable("automation_event", {
  id: varchar("id", { length: 191 }).primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  conversationId: text("conversation_id").references(() => conversation.id, { onDelete: "cascade" }),
  actorId: text("actor_id"),
  kind: varchar("kind", { length: 40 }).notNull(),
  reason: varchar("reason", { length: 80 }).notNull(),
  messageId: text("message_id"),
  createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("automation_event_org_conv_at_idx").on(t.organizationId, t.conversationId, t.createdAt)]);

export const awaySetting = mysqlTable("away_setting", {
  organizationId: text("organization_id").primaryKey().references(() => organization.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  activationId: text("activation_id"),
  activatedAt: timestamp("activated_at"),
  resumedAt: timestamp("resumed_at"),
  updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const awayReply = mysqlTable("away_reply", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  activationId: text("activation_id").notNull(),
  conversationId: text("conversation_id").notNull().references(() => conversation.id, { onDelete: "cascade" }),
  inboundMessageId: text("inbound_message_id").notNull().references(() => message.id, { onDelete: "cascade" }),
  sourceWhatsappWebAccountId: text("source_whatsapp_web_account_id"),
  status: text("status", { enum: ["pending", "sending", "sent", "skipped", "needs_review"] }).notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  leaseUntil: timestamp("lease_until"),
  outgoingMessageId: text("outgoing_message_id"),
  createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  uniqueIndex("away_reply_org_activation_chat_uq").on(t.organizationId, t.activationId, t.conversationId),
  index("away_reply_org_due_idx").on(t.organizationId, t.status, t.nextAttemptAt),
]);

export const marketplaceGreeting = mysqlTable("marketplace_greeting", {
  conversationId: text("conversation_id").primaryKey().references(() => conversation.id, { onDelete: "cascade" }),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  inboundMessageId: text("inbound_message_id").notNull().references(() => message.id, { onDelete: "cascade" }),
  sourceWhatsappWebAccountId: text("source_whatsapp_web_account_id").notNull(),
  status: text("status", { enum: ["pending", "sending", "sent", "skipped", "needs_review"] }).notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  leaseUntil: timestamp("lease_until"),
  outgoingMessageId: text("outgoing_message_id").references(() => message.id, { onDelete: "set null" }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [index("marketplace_greeting_org_due_idx").on(t.organizationId, t.status, t.nextAttemptAt)]);

/* ============================================================
 * 047 — Sincronización unidireccional con Google Contacts
 * ============================================================ */

/**
 * Conexión People API. Client secret y refresh token cifrados por separado;
 * el client id y el correo vinculado no son secretos.
 */
export const googleContactsCredentials = mysqlTable(
  "google_contacts_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    clientSecretCipher: text("google_contacts_client_secret_cipher").notNull(),
    clientSecretIv: text("google_contacts_client_secret_iv").notNull(),
    clientSecretTag: text("google_contacts_client_secret_tag").notNull(),
    refreshTokenCipher: text("google_contacts_refresh_token_cipher").notNull(),
    refreshTokenIv: text("google_contacts_refresh_token_iv").notNull(),
    refreshTokenTag: text("google_contacts_refresh_token_tag").notNull(),
    accountEmail: varchar("account_email", { length: 320 }).notNull(),
    status: text("status", { enum: ["connected", "error"] })
      .notNull()
      .default("connected"),
    lastSyncAt: timestamp("last_sync_at"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [uniqueIndex("google_contacts_credentials_org_uq").on(t.organizationId)]
);

/**
 * Intento OAuth de vida corta y de un solo uso. `state_hash` nunca guarda el
 * nonce que viaja a Google; el secreto del cliente también queda cifrado.
 */
export const googleContactsOauthAttempt = mysqlTable(
  "google_contacts_oauth_attempt",
  {
    id: text("id").primaryKey(),
    stateHash: text("state_hash").notNull(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    clientSecretCipher: text("google_contacts_client_secret_cipher").notNull(),
    clientSecretIv: text("google_contacts_client_secret_iv").notNull(),
    clientSecretTag: text("google_contacts_client_secret_tag").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("google_contacts_oauth_state_uq").on(t.stateHash),
    index("google_contacts_oauth_expiry_idx").on(t.expiresAt),
    index("google_contacts_oauth_owner_idx").on(t.organizationId, t.userId),
  ]
);

/**
 * Outbox/reconciliación por contacto. El hash convierte la revisión periódica
 * de contactos locales en un trabajo idempotente sin llamar a Google si nada
 * cambió; estado y reintento sobreviven al reinicio del proceso.
 */
export const googleContactsSync = mysqlTable(
  "google_contacts_sync",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    contactId: text("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    googleResourceName: text("google_resource_name"),
    googleEtag: text("google_etag"),
    contentHash: text("content_hash"),
    status: text("status", { enum: ["pending", "synced", "skipped", "error"] })
      .notNull()
      .default("pending"),
    lastError: text("last_error"),
    attempts: integer("attempts").notNull().default(0),
    retryAt: timestamp("retry_at"),
    createdAt: timestamp("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("google_contacts_sync_org_contact_uq").on(
      t.organizationId,
      t.contactId
    ),
    uniqueIndex("google_contacts_sync_org_resource_uq").on(
      t.organizationId,
      t.googleResourceName
    ),
    index("google_contacts_sync_pending_idx").on(
      t.organizationId,
      t.status,
      t.retryAt
    ),
  ]
);
