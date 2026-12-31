import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { hasVisibleMessageContent } from "@/lib/whatsapp-history";
import { normalizeMx } from "@/lib/meta/client";
import { publish } from "@/server/events/bus";
import { getCredentialsByPhoneNumberId } from "@/server/whatsapp/credentials";
import { deleteMediaFile, ensureAssetAvailable, saveMediaFile } from "@/server/whatsapp/media";
import type { Channel } from "@/lib/channels";
import type {
  WebhookMediaPayload,
  WebhookMessage,
  WebhookValue,
} from "@/server/inbox/webhook";
import {
  getOrCreateContactByIdentity,
  resolveIdentity,
  type ResolvedIdentity,
} from "@/server/inbox/identity";
import { shouldEnableLegacyRustConversation } from "@/server/whatsapp-rust/automation";
import { applyStatusUpdate } from "@/server/inbox/status";
import {
  anuncioDeMarketplace,
  anuncioDeWhatsapp,
  type AnuncioDeOrigen,
} from "@/server/attribution/referral";
import { registrarAnuncioDeOrigen } from "@/server/attribution/store";
import { onLeadActivity } from "@/server/inbox/lead-activity";
import { notifyAndroidDevices } from "@/server/notifications/push";
import { despachoActivo } from "@/server/brains/config";
import { despacharAlCerebro } from "@/server/dispatch/encolar";
import { auditAutomation, resumeForEligibleInbound } from "@/server/dispatch/audit";
import { handleAwayInbound } from "@/server/away/service";
import { handleGuidedNetflixCode, isNetflixCodeRequestConfirmation } from "@/server/streaming-box-codes/delivery";
import { enqueueGreetingForLiveDuplicate, enqueueMarketplaceGreeting } from "@/server/marketplace-greeting/service";
import { canAutoRespondInWhatsappChat, whatsappGroupName } from "@/lib/whatsapp-groups";
import {
  esSolicitudSoporteCuenta,
  pausarPorSoporteDeCuenta,
} from "@/server/bot/support-intent";

/** Tipos de contenido soportados; el resto se ignora sin error. */
const SUPPORTED_TYPES = new Set([
  "text",
  "image",
  "audio",
  "video",
  "document",
  "sticker",
  "location",
  "contacts",
]);

/** #78 — Respuestas de botón: entran como texto (ver `contenidoEntrante`). */
const BUTTON_REPLY_TYPES = new Set(["button", "interactive"]);

/**
 * #78 — Lo que escribió el cliente, también cuando lo hizo tocando un botón.
 *
 * Cuando el cliente toca un botón de respuesta rápida de una plantilla, Meta
 * manda `type: "button"` con el rótulo en `button.text`; cuando toca un botón
 * o una fila de lista de un mensaje interactivo, `type: "interactive"` con el
 * rótulo en `interactive.button_reply.title` o `interactive.list_reply.title`.
 * Para el negocio eso es un texto del cliente: entra a la bandeja, abre la
 * ventana de 24 h y dispara al agente igual que si lo hubiera tecleado. Se
 * guarda como `text` con el rótulo; el `payload`/`id` del botón no, porque el
 * mensaje no tiene campo para metadatos y el rótulo es lo que el cliente vio y
 * eligió. Devuelve null si la respuesta no trae ni rótulo ni identificador
 * (payload roto): quien llama la descarta con aviso, nunca revienta el webhook.
 */
export function contenidoEntrante(
  msg: WebhookMessage
): { type: string; text: string | null } | null {
  if (msg.type === "button") {
    const rotulo = limpio(msg.button?.text) ?? limpio(msg.button?.payload);
    return rotulo ? { type: "text", text: rotulo } : null;
  }
  if (msg.type === "interactive") {
    const reply = msg.interactive?.button_reply ?? msg.interactive?.list_reply;
    const rotulo = limpio(reply?.title) ?? limpio(reply?.id);
    return rotulo ? { type: "text", text: rotulo } : null;
  }
  return { type: msg.type, text: msg.text?.body ?? null };
}

function limpio(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

/** Tipos con archivo binario en Graph (008). */
const BINARY_MEDIA_TYPES = new Set([
  "image",
  "video",
  "audio",
  "document",
  "sticker",
] as const);

export type MediaInput = {
  kind: (typeof schema.mediaAsset.$inferSelect)["kind"];
  waMediaId: string | null;
  mimeType: string | null;
  fileName: string | null;
  caption: string | null;
  payload: unknown;
  fetchStatus: "available" | "pending" | "failed";
  fetchError?: string | null;
  /** Binario ya descargado por un transporte que no usa Graph API. */
  data?: Buffer | Uint8Array;
};

/**
 * 008 — Extrae el adjunto de un mensaje del webhook (entrante o echo).
 * Tolerante: payload incompleto → null (el mensaje se conserva sin adjunto).
 */
export function mediaInputFrom(msg: WebhookMessage): MediaInput | null {
  if (msg.type === "location" && msg.location) {
    const { latitude, longitude } = msg.location;
    if (typeof latitude !== "number" || typeof longitude !== "number") {
      return null;
    }
    return {
      kind: "location",
      waMediaId: null,
      mimeType: null,
      fileName: null,
      caption: null,
      payload: msg.location,
      fetchStatus: "available",
    };
  }
  if (msg.type === "contacts" && Array.isArray(msg.contacts) && msg.contacts.length) {
    return {
      kind: "contacts",
      waMediaId: null,
      mimeType: null,
      fileName: null,
      caption: null,
      payload: msg.contacts,
      fetchStatus: "available",
    };
  }
  if ((BINARY_MEDIA_TYPES as Set<string>).has(msg.type)) {
    const media = msg[msg.type as "image" | "video" | "audio" | "document" | "sticker"] as
      | WebhookMediaPayload
      | undefined;
    if (!media?.id) return null;
    return {
      kind: msg.type as MediaInput["kind"],
      waMediaId: media.id,
      mimeType: media.mime_type ?? null,
      fileName: media.filename ?? null,
      caption: media.caption ?? null,
      payload: null,
      fetchStatus: "pending",
    };
  }
  return null;
}

/**
 * Crea el media_asset de un mensaje recién insertado y dispara la descarga en
 * segundo plano si hay binario. Jamás lanza hacia el webhook (FR-013).
 */
async function attachMediaAsset(
  organizationId: string,
  messageId: string,
  media: MediaInput,
  historicalSync = false
): Promise<typeof schema.mediaAsset.$inferSelect | null> {
  try {
    const db = getDb();
    let storagePath: string | null = null;
    let fetchStatus = media.fetchStatus;
    let fetchError = media.fetchError ?? null;
    let fileSize: number | null = null;
    const assetId = newId("mediaAsset");
    if (media.data) {
      try {
        storagePath = await saveMediaFile(
          organizationId,
          assetId,
          media.data,
          media.mimeType ?? undefined
        );
        fetchStatus = "available";
        fileSize = media.data.byteLength;
      } catch {
        fetchStatus = "failed";
        fetchError = "No se pudo guardar el archivo en el CRM.";
      }
    }
    await db
      .insert(schema.mediaAsset)
      .values({
        id: assetId,
        organizationId,
        kind: media.kind,
        waMediaId: media.waMediaId,
        mimeType: media.mimeType,
        fileName: media.fileName,
        caption: media.caption,
        payload: media.payload ?? null,
        storagePath,
        fileSize,
        fetchStatus,
        fetchError,
      });
    const inserted = await db
      .select()
      .from(schema.mediaAsset)
      .where(eq(schema.mediaAsset.id, assetId))
      .limit(1);
    const asset = inserted[0];
    if (!asset) return null;
    await db
      .update(schema.message)
      .set({ mediaAssetId: asset.id })
      .where(eq(schema.message.id, messageId));
    if (asset.fetchStatus === "pending") {
      // La importación espera cada descarga para acotar la cola y la memoria.
      // Los mensajes en vivo conservan la descarga en segundo plano.
      if (historicalSync) {
        await ensureAssetAvailable(organizationId, asset.id, true, 1).catch(() => null);
      } else {
        void ensureAssetAvailable(organizationId, asset.id).catch(() => {});
      }
    }
    return asset;
  } catch (err) {
    console.warn(`[media] no se pudo registrar el adjunto de ${messageId}:`, err);
    return null;
  }
}

/**
 * Alta/resolución de contacto por teléfono (alta manual / seeds). La ingesta
 * del webhook usa `getOrCreateContactByIdentity` (003) — este helper deriva la
 * identidad del teléfono normalizado y delega ahí.
 */
export async function getOrCreateContact(
  organizationId: string,
  phone: string,
  name?: string | null
) {
  const normalized = normalizeMx(phone);
  return getOrCreateContactByIdentity(organizationId, {
    identity: normalized,
    phone: normalized,
    waUserId: null,
    profileName: name ?? null,
  });
}

export async function getOrCreateConversation(
  organizationId: string,
  contactId: string,
  opts?: {
    channel?: Channel;
    threadRef?: string | null;
    whatsappWebAccountId?: string | null;
    isGroup?: boolean;
    contactAiPaused?: boolean;
    restorePilotAi?: boolean;
  }
) {
  const db = getDb();
  const channel = opts?.channel ?? "whatsapp";
  const whatsappWebAccountId = opts?.whatsappWebAccountId ?? null;
  const id = newId("conversation");
  await db
    .insert(schema.conversation)
    .ignore()
    .values({
      id,
      organizationId,
      contactId,
      channel,
      channelThreadRef: opts?.threadRef ?? null,
      whatsappWebAccountId,
      // 027: hereda la pausa del contacto en el mismo INSERT. Si se leyera
      // antes, cada mensaje entrante pagaría una consulta más, y entre la
      // lectura y la inserción cabría el primer turno del agente.
      aiEnabled: opts?.isGroup
        ? false
        : sql<boolean>`coalesce((select not c.ai_paused from contact c where c.id = ${contactId}), true)`,
    });
  const inserted = await db
    .select()
    .from(schema.conversation)
    .where(scoped(
      schema.conversation.organizationId,
      organizationId,
      eq(schema.conversation.id, id)
    ))
    .limit(1);
  if (inserted[0]) return inserted[0];

  const rows = await db
    .select()
    .from(schema.conversation)
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.contactId, contactId),
        eq(schema.conversation.isTest, false),
        eq(schema.conversation.channel, channel),
        whatsappWebAccountId
          ? eq(schema.conversation.whatsappWebAccountId, whatsappWebAccountId)
          : sql`${schema.conversation.whatsappWebAccountId} is null`
      )
    )
    .limit(1);
  const existing = rows[0];
  if (!existing) throw new Error("conversación no encontrada tras upsert");
  if (opts?.isGroup && existing.aiEnabled) {
    await db
      .update(schema.conversation)
      .set({ aiEnabled: false, updatedAt: new Date() })
      .where(scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, existing.id)
      ));
    existing.aiEnabled = false;
  }
  const legacyRustChatCandidate = shouldEnableLegacyRustConversation({
    accountId: whatsappWebAccountId,
    aiEnabled: existing.aiEnabled,
    handoffAt: existing.handoffAt,
    contactAiPaused: opts?.contactAiPaused ?? false,
    isGroup: opts?.isGroup ?? false,
    inboundTurn: opts?.restorePilotAi ?? false,
    lastExplicitControl: null,
  });
  if (legacyRustChatCandidate) {
    const [lastControl] = await db.select({ reason: schema.automationEvent.reason })
      .from(schema.automationEvent)
      .where(scoped(
        schema.automationEvent.organizationId,
        organizationId,
        eq(schema.automationEvent.conversationId, existing.id),
        eq(schema.automationEvent.kind, "control"),
        inArray(schema.automationEvent.reason, ["paused", "resumed"])
      ))
      .orderBy(desc(schema.automationEvent.createdAt))
      .limit(1);
    if (lastControl?.reason !== "paused") {
      const [updated] = await db.update(schema.conversation).set({ aiEnabled: true, updatedAt: new Date() }).where(scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, existing.id),
        eq(schema.conversation.aiEnabled, false),
        eq(schema.conversation.aiControlVersion, existing.aiControlVersion),
        isNull(schema.conversation.handoffAt),
        sql`not exists (select 1 from contact c where c.id = ${contactId} and c.organization_id = ${organizationId} and c.ai_paused = true)`
      ));
      if (updated.affectedRows === 1) existing.aiEnabled = true;
    }
  }
  // 014: el hilo de la plataforma puede aparecer despues (o cambiar); se
  // guarda en cuanto se conoce para poder responder.
  if (opts?.threadRef && existing.channelThreadRef !== opts.threadRef) {
    await db
      .update(schema.conversation)
      .set({ channelThreadRef: opts.threadRef, updatedAt: new Date() })
      .where(scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, existing.id)
      ));
    existing.channelThreadRef = opts.threadRef;
  }
  return existing;
}

/**
 * Procesa el `value` de un cambio `messages` del webhook: mensajes entrantes
 * (idempotentes por wa_message_id) y actualizaciones de estado.
 */
export async function processMessagesValue(value: WebhookValue): Promise<void> {
  const phoneNumberId = value.metadata?.phone_number_id;
  if (!phoneNumberId) return;

  const credentials = await getCredentialsByPhoneNumberId(phoneNumberId);
  if (!credentials) {
    // Caso típico: webhook/override configurado ANTES de guardar la conexión
    // en el wizard — el evento llega pero no hay a qué organización enrutarlo.
    console.warn(
      `[webhook] evento para phone_number_id desconocido (${phoneNumberId}): ` +
        "guarda la conexión en Configuración → WhatsApp para recibir mensajes"
    );
    return;
  }

  const organizationId = credentials.organizationId;

  for (const status of value.statuses ?? []) {
    await applyStatusUpdate(organizationId, status);
  }

  for (const msg of value.messages ?? []) {
    if (!SUPPORTED_TYPES.has(msg.type) && !BUTTON_REPLY_TYPES.has(msg.type)) {
      continue; // reacciones, etc.: ignorar
    }
    const contenido = contenidoEntrante(msg);
    if (!contenido) {
      console.warn(
        `[webhook] respuesta de botón ${msg.id} (${msg.type}) sin rótulo ni identificador: descartada`
      );
      continue;
    }
    const resolved = resolveIdentity(msg, value.contacts);
    if (!resolved) {
      // Mensaje sin NINGUNA identidad utilizable (ni teléfono ni BSUID):
      // registrar y descartar — jamás reventar el webhook (003).
      console.warn(
        `[webhook] mensaje ${msg.id} sin identidad utilizable (sin from ni from_user_id): descartado`
      );
      continue;
    }
    await ingestInboundMessage({
      organizationId,
      identity: resolved,
      waMessageId: msg.id,
      type: contenido.type,
      text: contenido.text,
      timestamp: msg.timestamp,
      media: mediaInputFrom(msg),
      // 018: normalizado aquí, en el adaptador del canal; la ingesta no sabe
      // de qué forma lo mandó Meta.
      anuncio: anuncioDeWhatsapp(msg.referral),
    });
  }
}

/**
 * 008 — Echoes de coexistence (`smb_message_echoes`): mensajes que el dueño
 * envió A MANO desde la app de WhatsApp Business del teléfono. Se registran
 * como salientes `origin='manual'` y pausan la IA (decisión del dueño
 * 2026-08-04). JAMÁS tocan la ventana de 24 h ni disparan al agente.
 */
export async function processEchoesValue(value: WebhookValue): Promise<void> {
  const phoneNumberId = value.metadata?.phone_number_id;
  if (!phoneNumberId) return;

  const credentials = await getCredentialsByPhoneNumberId(phoneNumberId);
  if (!credentials) {
    console.warn(
      `[webhook] echo para phone_number_id desconocido (${phoneNumberId}): descartado`
    );
    return;
  }

  // Meta documenta `message_echoes`; parser tolerante a `messages` (R1).
  const echoes = value.message_echoes ?? value.messages ?? [];
  for (const echo of echoes) {
    if (!SUPPORTED_TYPES.has(echo.type)) continue;
    if (!echo.to) {
      console.warn(`[webhook] echo ${echo.id} sin destinatario: descartado`);
      continue;
    }
    try {
      await ingestManualEcho(credentials.organizationId, echo);
    } catch (err) {
      // Un echo malformado jamás tumba el webhook (edge case del spec).
      console.error(`[webhook] error procesando echo ${echo.id}:`, err);
    }
  }
}

async function ingestManualEcho(
  organizationId: string,
  echo: WebhookMessage
): Promise<void> {
  const identity = normalizeMx(echo.to!);

  await ingestManualOutboundMessage({
    organizationId,
    identity: {
      identity,
      phone: identity,
      waUserId: null,
      profileName: null,
    },
    waMessageId: echo.id,
    type: echo.type,
    text: echo.text?.body ?? null,
    timestamp: echo.timestamp,
    media: mediaInputFrom(echo),
  });
}

/**
 * Registra un mensaje saliente escrito manualmente por el dueño desde
 * WhatsApp. Lo comparten el echo de Meta y el transporte WhatsApp Web para
 * que ambos caminos tengan la misma idempotencia y publiquen la conversación.
 */
export async function ingestManualOutboundMessage(input: {
  organizationId: string;
  whatsappWebAccountId?: string | null;
  identity: ResolvedIdentity;
  waMessageId: string;
  type: string;
  text: string | null;
  timestamp: string;
  media?: MediaInput | null;
  replyTo?: WhatsappReplySnapshot | null;
  /** Importar historial no debe pausar al agente ni sonar como mensaje nuevo. */
  historicalSync?: boolean;
}): Promise<void> {
  if (!hasVisibleMessageContent({ ...input, replyToMessageId: input.replyTo?.waMessageId,
    replyToText: input.replyTo?.text })) return;
  const db = getDb();

  const { contact } = await getOrCreateContactByIdentity(
    input.organizationId,
    input.identity
  );
  const conversation = await getOrCreateConversation(
    input.organizationId,
    contact.id,
    {
      channel: input.identity.channel ?? "whatsapp",
      whatsappWebAccountId: input.whatsappWebAccountId,
      isGroup: input.identity.isGroup,
    }
  );
  const waTimestamp = toDate(input.timestamp);
  const replyTo = await localWhatsappReplySnapshot({
    organizationId: input.organizationId,
    conversationId: conversation.id,
    whatsappWebAccountId: input.whatsappWebAccountId,
    snapshot: input.replyTo,
  });

  // Idempotencia dura: los mensajes ya registrados (o echoes repetidos) no
  // duplican efectos — mismo wa_message_id → sin inserción ni handoff extra.
  const messageId = newId("message");
  await db
    .insert(schema.message)
    .ignore()
    .values({
      id: messageId,
      organizationId: input.organizationId,
      conversationId: conversation.id,
      waMessageId: input.waMessageId,
      senderName: null,
      direction: "out",
      type: input.type,
      text: input.text,
      status: "sent",
      origin: "manual",
      waTimestamp,
      ...replyTo,
    });
  const inserted = await db
    .select()
    .from(schema.message)
    .where(scoped(
      schema.message.organizationId,
      input.organizationId,
      eq(schema.message.id, messageId)
    ))
    .limit(1);
  const message = inserted[0];
  if (!message) {
    await restoreEmptyWhatsappWebMessageText(input);
    return; // echo duplicado: no crea saludo ni otros efectos
  }

  const asset = input.media
    ? await attachMediaAsset(input.organizationId, message.id, input.media, input.historicalSync)
    : null;

  // Solo lastMessageAt: un mensaje del negocio NUNCA abre la ventana de 24 h.
  await db
    .update(schema.conversation)
    .set({ lastMessageAt: sql`greatest(coalesce(${schema.conversation.lastMessageAt}, ${waTimestamp}), ${waTimestamp})`, updatedAt: new Date() })
    .where(eq(schema.conversation.id, conversation.id));

  if (!input.historicalSync) {
    // Pausa automática de la IA, idempotente y atómica (solo si no hay handoff).
    const openConversation = await db
      .select({ id: schema.conversation.id })
      .from(schema.conversation)
      .where(
        and(
          eq(schema.conversation.id, conversation.id),
          sql`${schema.conversation.handoffAt} is null`
        )
      )
      .limit(1);
    await db
      .update(schema.conversation)
      .set({
        aiEnabled: false,
        handoffAt: new Date(),
        handoffReason: "manual_reply",
        aiControlVersion: sql`${schema.conversation.aiControlVersion}+1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.conversation.id, conversation.id),
          sql`${schema.conversation.handoffAt} is null`
        )
      );
    if (openConversation[0]) {
      await auditAutomation(input.organizationId, "human_reply", conversation.id);
      console.log(
        `[webhook] respuesta manual del dueño en ${conversation.id} — IA pausada (manual_reply)`
      );
    }
  }

  if (!input.historicalSync) {
    publish(input.organizationId, {
      type: "message.new",
      data: {
        conversationId: conversation.id,
        message: serializeMessage(message, asset),
        isGroup: contact.isGroup,
      },
    });
    if (!contact.isGroup) {
      void notifyAndroidDevices(input.organizationId, {
        kind: "new_message",
      }).catch(() => {});
    }
  }
  publish(input.organizationId, {
    type: "conversation.updated",
    data: { conversation: { id: conversation.id } },
  });
}

/** Crea el hilo vacío de un grupo existente al sincronizar los chats del QR. */
export async function ensureWhatsappWebGroupConversation(input: {
  organizationId: string;
  whatsappWebAccountId: string;
  groupId: string;
  groupName: string | null;
}): Promise<string | null> {
  if (!input.groupId.endsWith("@g.us")) return null;
  const db = getDb();
  const { contact } = await getOrCreateContactByIdentity(input.organizationId, {
    identity: input.groupId,
    phone: null,
    waUserId: null,
    profileName: whatsappGroupName(input.groupName, input.groupId),
    isGroup: true,
  });
  const existing = await db
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(
      and(
        eq(schema.conversation.organizationId, input.organizationId),
        eq(schema.conversation.contactId, contact.id),
        eq(schema.conversation.channel, "whatsapp"),
        eq(schema.conversation.isTest, false),
        eq(schema.conversation.whatsappWebAccountId, input.whatsappWebAccountId)
      )
    )
    .limit(1);
  const conversation = await getOrCreateConversation(
    input.organizationId,
    contact.id,
    {
      channel: "whatsapp",
      whatsappWebAccountId: input.whatsappWebAccountId,
      isGroup: true,
    }
  );
  if (!existing[0]) {
    publish(input.organizationId, {
      type: "conversation.updated",
      data: { conversation: { id: conversation.id } },
    });
  }
  return conversation.id;
}

/**
 * Replica en la bandeja el contador de no leídos que mantiene WhatsApp Web.
 * Se limita a la organización, línea QR y tipo de chat para no mezclar
 * conversaciones de otras cuentas/canales.
 */
export async function syncWhatsappWebUnreadCount(input: {
  organizationId: string;
  whatsappWebAccountId: string;
  identity: string;
  phone: string | null;
  isGroup: boolean;
  unreadCount: number;
}): Promise<void> {
  const unreadCount = Math.max(0, Math.trunc(input.unreadCount));
  if (!Number.isFinite(unreadCount)) return;

  const db = getDb();
  const scope = [
    eq(schema.conversation.organizationId, input.organizationId),
    eq(schema.conversation.whatsappWebAccountId, input.whatsappWebAccountId),
    eq(schema.conversation.channel, "whatsapp"),
    eq(schema.conversation.isTest, false),
    eq(schema.contact.organizationId, input.organizationId),
    eq(schema.contact.channel, "whatsapp"),
    eq(schema.contact.isGroup, input.isGroup),
  ];
  const selectMatching = (identityMatcher: ReturnType<typeof eq>) => db
    .select({
      id: schema.conversation.id,
      unreadCount: schema.conversation.unreadCount,
    })
    .from(schema.conversation)
    .innerJoin(schema.contact, eq(schema.conversation.contactId, schema.contact.id))
    .where(and(...scope, identityMatcher))
    .limit(2);

  // Priorizar el LID/JID exacto. Solo se recurre al teléfono cuando aún no
  // hay una coincidencia exacta, como en conversaciones creadas antes de que
  // WhatsApp migrara la identidad de @c.us a @lid.
  let matches = await selectMatching(eq(schema.contact.waIdentity, input.identity));
  if (matches.length === 0 && input.phone && !input.isGroup) {
    matches = await selectMatching(or(
      eq(schema.contact.waIdentity, input.phone),
      eq(schema.contact.phone, input.phone)
    )!);
  }
  // Una coincidencia ambigua no debe modificar hilos ajenos por teléfono.
  const match = matches[0];
  if (matches.length !== 1 || !match || match.unreadCount === unreadCount) return;

  const conversationId = match.id;
  await db
    .update(schema.conversation)
    .set({ unreadCount, updatedAt: new Date() })
    .where(and(
      eq(schema.conversation.organizationId, input.organizationId),
      eq(schema.conversation.id, conversationId),
      eq(schema.conversation.whatsappWebAccountId, input.whatsappWebAccountId)
    ));
  publish(input.organizationId, {
    type: "conversation.updated",
    data: { conversation: { id: conversationId } },
  });
}

export async function ingestInboundMessage(input: {
  organizationId: string;
  whatsappWebAccountId?: string | null;
  identity: ResolvedIdentity;
  waMessageId: string;
  type: string;
  text: string | null;
  senderName?: string | null;
  timestamp: string;
  media?: MediaInput | null;
  replyTo?: WhatsappReplySnapshot | null;
  /** El historial recuperado no debe modificar el contador no leído ni activar el bot. */
  historicalSync?: boolean;
  /** Momento en que whatsapp-web.js recibió el evento, solo para medir latencia. */
  webReceivedAt?: number;
  /** 014: hilo en la plataforma de origen (Zernio); null en WhatsApp. */
  threadRef?: string | null;
  /** 016/018: el anuncio que abrió la conversación, ya normalizado por el canal. */
  anuncio?: AnuncioDeOrigen | null;
  /** No despachar si falló el almacenamiento de un binario ya descargado. */
  requireAvailableMedia?: boolean;
}): Promise<void> {
  // Antes de crear contacto, hilo, no leído, notificación o turno automático.
  if (!hasVisibleMessageContent({ ...input, replyToMessageId: input.replyTo?.waMessageId,
    replyToText: input.replyTo?.text })) return;
  const db = getDb();
  const { organizationId } = input;

  const { contact } = await getOrCreateContactByIdentity(
    organizationId,
    input.identity
  );
  const conversation = await getOrCreateConversation(
    organizationId,
    contact.id,
    {
      channel: contact.channel,
      threadRef: input.threadRef ?? null,
      whatsappWebAccountId: input.whatsappWebAccountId,
      isGroup: input.identity.isGroup,
      contactAiPaused: contact.aiPaused,
      restorePilotAi: true,
    }
  );
  const supportRequest =
    !input.historicalSync &&
    !contact.isGroup &&
    esSolicitudSoporteCuenta(input.text);

  // 016/018 — Si el mensaje viene de un anuncio, capturar su origen ANTES del
  // dedup de mensaje: es idempotente por sí mismo (el primer anuncio gana) y
  // así un reintento de Meta que llegue con el referral no lo pierde por
  // haberse cortado antes en el dedup. Siempre, desde 018: la bandeja dice de
  // qué anuncio llegó cada quien; sin la bandera ATRIBUCION se guarda sin el
  // identificador de clic (lo decide `registrarAnuncioDeOrigen`). Si falla,
  // el mensaje del cliente entra igual: el anuncio es contexto, el mensaje es
  // lo que importa.
  let anuncio = input.anuncio;
  if (!anuncio && input.type === "text" && contact.channel === "whatsapp") {
    const inferred = anuncioDeMarketplace(input.text);
    if (inferred) {
      const [previousInbound] = await db
        .select({ id: schema.message.id })
        .from(schema.message)
        .where(
          scoped(
            schema.message.organizationId,
            organizationId,
            eq(schema.message.conversationId, conversation.id),
            eq(schema.message.direction, "in")
          )
        )
        .limit(1);
      if (!previousInbound) anuncio = inferred;
    }
  }
  if (anuncio) {
    try {
      await registrarAnuncioDeOrigen({
        organizationId,
        contactId: contact.id,
        conversationId: conversation.id,
        anuncio,
      });
    } catch (err) {
      console.warn(
        `[atribucion] no se registró el anuncio de ${conversation.id}:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  const waTimestamp = toDate(input.timestamp);
  const replyTo = await localWhatsappReplySnapshot({
    organizationId,
    conversationId: conversation.id,
    whatsappWebAccountId: input.whatsappWebAccountId,
    snapshot: input.replyTo,
  });

  // Idempotencia dura del mensaje; el evento vivo puede habilitar un saludo
  // que no se encoló cuando el historial guardó primero esa misma entrada.
  const messageId = newId("message");
  await db
    .insert(schema.message)
    .ignore()
    .values({
      id: messageId,
      organizationId,
      conversationId: conversation.id,
      waMessageId: input.waMessageId,
      direction: "in",
      type: input.type,
      text: input.text,
      senderName: input.senderName ?? null,
      status: "delivered",
      waTimestamp,
      ...replyTo,
    });
  const inserted = await db
    .select()
    .from(schema.message)
    .where(eq(schema.message.id, messageId))
    .limit(1);
  const message = inserted[0];
  if (!message) {
    // Los reintentos durables del conector Rust no deben volver a disparar
    // automatizaciones; la clave de WhatsApp hace idempotente el guardado.
    if (await restoreEmptyWhatsappWebMessageText(input)) return;
    if (supportRequest) {
      try {
        await pausarPorSoporteDeCuenta({
          organizationId,
          conversationId: conversation.id,
          inboundText: input.text,
        });
      } catch (error) {
        console.error(
          `[inbox] no se pudo pausar la IA por solicitud de soporte en ${conversation.id}:`,
          error instanceof Error ? error.message : error
        );
      }
    }
    if (await handleAwayInbound({ organizationId, conversationId: conversation.id,
      waMessageId: input.waMessageId, historicalSync: input.historicalSync })) return;
    if (!supportRequest) {
      await enqueueGreetingForLiveDuplicate({ organizationId, conversationId: conversation.id,
        waMessageId: input.waMessageId, type: input.type, text: input.text, historicalSync: input.historicalSync });
    }
    return;
  }

  const asset = input.media
    ? await attachMediaAsset(organizationId, message.id, input.media, input.historicalSync)
    : null;

  await db
    .update(schema.conversation)
    .set({
      lastInboundAt: sql`greatest(coalesce(${schema.conversation.lastInboundAt}, ${waTimestamp}), ${waTimestamp})`,
      lastMessageAt: sql`greatest(coalesce(${schema.conversation.lastMessageAt}, ${waTimestamp}), ${waTimestamp})`,
      ...(input.historicalSync
        ? {}
        : { unreadCount: sql`${schema.conversation.unreadCount} + 1` }),
      updatedAt: new Date(),
    })
    .where(scoped(
      schema.conversation.organizationId,
      organizationId,
      eq(schema.conversation.id, conversation.id)
    ));

  if (supportRequest) {
    try {
      await pausarPorSoporteDeCuenta({
        organizationId,
        conversationId: conversation.id,
        inboundText: input.text,
        messageId: message.id,
      });
    } catch (error) {
      console.error(
        `[inbox] no se pudo pausar la IA por solicitud de soporte en ${conversation.id}:`,
        error instanceof Error ? error.message : error
      );
    }
  }

  if (!input.historicalSync) {
    publish(organizationId, {
      type: "message.new",
      data: {
        conversationId: conversation.id,
        message: serializeMessage(message, asset),
        isGroup: contact.isGroup,
      },
    });
    if (!contact.isGroup) {
      void notifyAndroidDevices(organizationId, {
        kind: "new_message",
      }).catch(() => {});
    }
  }
  if (input.webReceivedAt !== undefined) {
    const eventToInboxMs = Date.now() - input.webReceivedAt;
    if (eventToInboxMs >= 1_000) {
      console.warn(
        `[whatsapp-web] evento→bandeja ${eventToInboxMs}ms (tipo=${input.type}; grupo=${contact.isGroup})`
      );
    }
  }

  if (input.whatsappWebAccountId && !contact.isGroup) {
    // El mensaje y el orden de la conversación ya están guardados: publicar
    // ahora evita que el cálculo del pipeline retrase la bandeja/SSE.
    void onLeadActivity(organizationId, contact.id, waTimestamp)
      .catch((error: unknown) => {
        console.error(
          `[whatsapp-web] no se actualizó el lead de ${conversation.id}:`,
          error instanceof Error ? error.message : error
        );
      })
      .finally(() => {
        publish(organizationId, {
          type: "conversation.updated",
          data: { conversation: { id: conversation.id } },
        });
      });
  } else {
    if (!contact.isGroup) {
      await onLeadActivity(organizationId, contact.id, waTimestamp);
    }
    publish(organizationId, {
      type: "conversation.updated",
      data: { conversation: { id: conversation.id } },
    });
  }

  if (input.requireAvailableMedia && asset?.fetchStatus !== "available") return;

  // 062 — El saludo guardado es una automatización explícita, sin turno de IA.
  if (await handleAwayInbound({ organizationId, conversationId: conversation.id,
    messageId: message.id, historicalSync: input.historicalSync })) return;
  if (input.whatsappWebAccountId && !input.historicalSync && !contact.isGroup && !contact.isSystem && message.type === "text"
    && isNetflixCodeRequestConfirmation(message.text) && await handleGuidedNetflixCode(organizationId, conversation.id, message.id)) return;
  const greeted = supportRequest
    ? false
    : await enqueueMarketplaceGreeting({ organizationId, conversationId: conversation.id,
        messageId: message.id, type: message.type, text: message.text, historicalSync: input.historicalSync });
  // 036 — Quien contesta es el cerebro conectado; sin él, una persona. El
  // 025: `message.id` es lo que el despacho le debe al cerebro.
  if (!supportRequest && !greeted && !input.historicalSync && canAutoRespondInWhatsappChat(contact.isGroup) && despachoActivo()) {
    await resumeForEligibleInbound(organizationId, conversation.id, message.id);
    await despacharAlCerebro(conversation.id, organizationId, message.id);
  }
}

function toDate(timestamp: string): Date {
  const n = Number(timestamp);
  if (Number.isFinite(n) && n > 0) return new Date(n * 1000);
  return new Date();
}

export function serializeMessage(
  m: typeof schema.message.$inferSelect,
  media: typeof schema.mediaAsset.$inferSelect | null = null
) {
  return {
    id: m.id,
    conversationId: m.conversationId,
    direction: m.direction,
    type: m.type,
    text: m.text,
    senderName: m.senderName,
    status: m.status,
    /** Motivo del fallo, ya traducido a algo accionable (`describeSendError`). */
    error: m.error,
    aiGenerated: m.aiGenerated,
    origin: m.origin,
    replyToMessageId: m.replyToMessageId,
    replyToText: m.replyToText,
    replyToSenderName: m.replyToSenderName,
    replyToType: m.replyToType,
    editedAt: m.editedAt?.toISOString() ?? null,
    media: media
      ? {
          assetId: media.id,
          kind: media.kind,
          mimeType: media.mimeType,
          fileName: media.fileName,
          fileSize: media.fileSize,
          caption: media.caption,
          fetchStatus: media.fetchStatus,
          fetchError: media.fetchError,
          payload: media.payload,
        }
      : null,
    createdAt: (m.waTimestamp ?? m.createdAt).toISOString(),
  };
}

export type WhatsappReplySnapshot = {
  waMessageId: string;
  text: string | null;
  senderName: string | null;
  type: string;
};

async function localWhatsappReplySnapshot(input: {
  organizationId: string;
  conversationId: string;
  whatsappWebAccountId?: string | null;
  snapshot?: WhatsappReplySnapshot | null;
}) {
  const snapshot = input.snapshot;
  const empty = {
    replyToMessageId: null,
    replyToWaMessageId: null,
    replyToText: null,
    replyToSenderName: null,
    replyToType: null,
  };
  if (!snapshot || !input.whatsappWebAccountId) return empty;
  if (!snapshot.waMessageId.startsWith(`web:${input.whatsappWebAccountId}:`)) {
    return empty;
  }
  const [parent] = await getDb()
    .select({ id: schema.message.id })
    .from(schema.message)
    .where(and(
      eq(schema.message.organizationId, input.organizationId),
      eq(schema.message.conversationId, input.conversationId),
      eq(schema.message.waMessageId, snapshot.waMessageId)
    ))
    .limit(1);
  return {
    replyToMessageId: parent?.id ?? null,
    replyToWaMessageId: snapshot.waMessageId,
    replyToText: snapshot.text,
    replyToSenderName: snapshot.senderName,
    replyToType: snapshot.type,
  };
}

/** Recupera texto perdido sin reeditar, notificar, responder ni alterar no leídos. */
export async function restoreEmptyWhatsappWebMessageText(input: {
  organizationId: string; waMessageId: string; text: string | null;
}): Promise<boolean> {
  if (!input.waMessageId.startsWith("web:") || !input.text?.trim()) return false;
  const db = getDb();
  const [result] = await db.update(schema.message).set({ text: input.text }).where(scoped(
    schema.message.organizationId, input.organizationId,
    eq(schema.message.waMessageId, input.waMessageId), eq(schema.message.type, "text"),
    sql`nullif(trim(${schema.message.text}), '') is null`,
    sql`${schema.message.mediaAssetId} is null and ${schema.message.error} is null
      and ${schema.message.replyToMessageId} is null and ${schema.message.replyToText} is null`
  ));
  if (!result.affectedRows) return false;
  const [message] = await db.select().from(schema.message).where(scoped(
    schema.message.organizationId, input.organizationId, eq(schema.message.waMessageId, input.waMessageId)
  )).limit(1);
  if (message) {
    await db.update(schema.conversation).set({ updatedAt: new Date() }).where(scoped(
      schema.conversation.organizationId, input.organizationId, eq(schema.conversation.id, message.conversationId)
    ));
    publish(input.organizationId, { type: "message.updated",
      data: { conversationId: message.conversationId, message: serializeMessage(message) } });
    publish(input.organizationId, { type: "conversation.updated", data: { conversation: { id: message.conversationId } } });
  }
  return true;
}

/** Persiste una edición recibida de WhatsApp Web y actualiza la bandeja sin duplicar la burbuja. */
export async function ingestWhatsappWebMessageEdit(input: {
  organizationId: string;
  waMessageId: string;
  text: string;
}): Promise<boolean> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.message)
    .where(and(
      eq(schema.message.organizationId, input.organizationId),
      eq(schema.message.waMessageId, input.waMessageId),
      eq(schema.message.type, "text")
    ))
    .limit(1);
  if (!existing || existing.text === input.text) return Boolean(existing);

  const editedAt = new Date();
  await db
    .update(schema.message)
    .set({ text: input.text, editedAt })
    .where(and(
      eq(schema.message.organizationId, input.organizationId),
      eq(schema.message.id, existing.id),
      eq(schema.message.type, "text")
    ));
  const [updated] = await db
    .select()
    .from(schema.message)
    .where(and(
      eq(schema.message.organizationId, input.organizationId),
      eq(schema.message.id, existing.id)
    ))
    .limit(1);
  if (!updated) return false;
  publish(input.organizationId, {
    type: "message.updated",
    data: {
      conversationId: updated.conversationId,
      message: serializeMessage(updated),
    },
  });
  return true;
}

/** Marca en el CRM una revocación confirmada por WhatsApp y limpia su copia local. */
export async function ingestWhatsappWebMessageRevocation(input: {
  organizationId: string;
  waMessageId: string;
  placeholder: string;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.message)
    .where(and(
      eq(schema.message.organizationId, input.organizationId),
      eq(schema.message.waMessageId, input.waMessageId)
    ))
    .limit(1);
  if (!existing) return null;

  const changed = existing.type !== "revoked" || existing.text !== input.placeholder || Boolean(existing.mediaAssetId);
  if (!changed) return serializeMessage(existing);

  await db
    .update(schema.message)
    .set({ type: "revoked", text: input.placeholder, mediaAssetId: null, error: null })
    .where(and(
      eq(schema.message.organizationId, input.organizationId),
      eq(schema.message.id, existing.id)
    ));
  await db
    .update(schema.message)
    .set({ replyToText: input.placeholder })
    .where(and(
      eq(schema.message.organizationId, input.organizationId),
      eq(schema.message.conversationId, existing.conversationId),
      eq(schema.message.replyToWaMessageId, input.waMessageId)
    ));

  if (existing.mediaAssetId) {
    const [messageReference] = await db
      .select({ id: schema.message.id })
      .from(schema.message)
      .where(eq(schema.message.mediaAssetId, existing.mediaAssetId))
      .limit(1);
    const [attributionReference] = await db
      .select({ id: schema.adAttribution.id })
      .from(schema.adAttribution)
      .where(eq(schema.adAttribution.imageAssetId, existing.mediaAssetId))
      .limit(1);
    if (!messageReference && !attributionReference) {
      await db.delete(schema.mediaAsset).where(and(
        eq(schema.mediaAsset.organizationId, input.organizationId),
        eq(schema.mediaAsset.id, existing.mediaAssetId)
      ));
      await deleteMediaFile(input.organizationId, existing.mediaAssetId).catch((error: unknown) => {
        console.warn("[whatsapp] no se pudo borrar la copia local del adjunto revocado:", error);
      });
    }
  }

  const [updated] = await db
    .select()
    .from(schema.message)
    .where(and(
      eq(schema.message.organizationId, input.organizationId),
      eq(schema.message.id, existing.id)
    ))
    .limit(1);
  if (!updated) return null;
  const payload = serializeMessage(updated);
  publish(input.organizationId, {
    type: "message.updated",
    data: { conversationId: updated.conversationId, message: payload },
  });
  return payload;
}
