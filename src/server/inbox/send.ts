import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { newId } from "@/lib/db/ids";
import { isAnimatedWebp } from "@/lib/stickers";
import { graphRequest, MetaApiError, normalizeRecipient } from "@/lib/meta/client";
import { destinatarioMeta, type Destinatario } from "@/lib/meta/destinatario";
import { publish } from "@/server/events/bus";
import {
  getCredentialsByOrg,
  markReconnectRequired,
  type Credentials,
} from "@/server/whatsapp/credentials";
import { isWindowOpen, replyWindow } from "@/server/inbox/window";
import { plainSocialText } from "@/lib/social-text";
import { IG_PREFIX } from "@/server/inbox/identity";
import {
  getInstagramCredentialsByOrg,
  markInstagramReconnectRequired,
  type InstagramCredentials,
} from "@/server/instagram/credentials";
import { sendInstagramText } from "@/server/instagram/send";
import { FB_PREFIX } from "@/server/inbox/identity";
import {
  getMessengerCredentialsByOrg,
  markMessengerReconnectRequired,
  type MessengerCredentials,
} from "@/server/messenger/credentials";
import { sendMessengerText } from "@/server/messenger/send";
import { TT_PREFIX } from "@/server/inbox/identity";
import {
  getTiktokCredentialsByOrg,
  markTiktokReconnectRequired,
  type TiktokCredentials,
} from "@/server/tiktok/credentials";
import { sendTiktokText } from "@/server/tiktok/send";
import {
  cabeOtroMensaje,
  salientesDesdeElUltimoEntrante,
} from "@/server/inbox/outbound-cap";
import {
  capabilitiesFor,
  outboundLimitMessage,
  textFits,
  textLimitMessage,
  windowClosedMessage,
  windowMsFor,
  aiWindowClosedMessage,
} from "@/server/channels/capabilities";
import { isChannelEnabled } from "@/server/channels/enabled";
import { serializeMessage } from "@/server/inbox/ingest";
import { getAwaySettings } from "@/server/away/settings";
import { awayAllowsReply } from "@/lib/away-mode";
import { auditAutomation, automationState, automationToken, takeHumanControl } from "@/server/dispatch/audit";
import {
  singleReadyWhatsappWebAccount,
  sendWhatsappWebLocation,
  sendWhatsappWebMedia,
  sendWhatsappWebContact,
  sendWhatsappWebReply,
  sendWhatsappWebText,
  parseWhatsappWebMessageId,
} from "@/server/whatsapp-web/client";
import { saveWhatsappContactCard } from "@/server/inbox/contact-card";
import { usesWhatsappWeb } from "@/server/whatsapp/transport";
import { citaParaRust } from "@/server/whatsapp-rust/identidad";
import { lineaWhatsappRustConfigurada, sendWhatsappRustMedia, sendWhatsappRustStructured, sendWhatsappRustText, whatsappRustEnabled } from "@/server/whatsapp-rust/client";
import { whatsappWebGroupRecipient } from "@/lib/whatsapp-groups";
import { whatsappWebIndividualRecipient } from "@/lib/whatsapp-web-recipient";
import { canSendOnManualWhatsappLine, isWhatsappWebManualOnly, WHATSAPP_MANUAL_ONLY_MESSAGE } from "@/server/whatsapp-web/suspension";
import {
  saveMediaFile,
  uploadGraphMedia,
  validateOutgoing,
} from "@/server/whatsapp/media";

/** Error tipado del envío; `code` mapea a HTTP en la capa de API. */
export class SendError extends Error {
  code:
    | "sandbox_violation"
    | "not_connected"
    | "reconnect_required"
    | "window_closed"
    /** 022: el canal no admite más mensajes hasta que el cliente escriba. */
    | "message_limit"
    /** 022: el texto no cabe en el canal de esa conversación. */
    | "text_too_long"
    | "meta_error"
    | "meta_unavailable"
    | "whatsapp_web_error"
    | "reply_unavailable"
    | "upload_failed";
  /** 008: presente cuando el fallo ocurrió TRAS persistir el mensaje (failed). */
  messageId?: string;

  constructor(code: SendError["code"], message: string) {
    super(message);
    this.name = "SendError";
    this.code = code;
  }
}

type SendResult = { messageId: string };

type SendTarget = {
  conversation: typeof schema.conversation.$inferSelect;
  /** null cuando el destino no es WhatsApp (014). */
  credentials: Credentials | null;
  /** El destinatario en la forma que Meta espera: `to` o `recipient`. */
  destinatario: Destinatario;
  /** El identificador a secas, para lo que no arma un payload de Graph. */
  recipient: string;
  /** Número QR que recibió el hilo; solo existe para WhatsApp Web. */
  whatsappWebAccountId?: string;
  /** 094: transporte dedicado por sesión, independiente del modo global. */
  whatsappConnector?: "web" | "rust";
  /** 014: presente solo en conversaciones de Instagram. */
  instagram?: InstagramCredentials;
  /** 017: presente solo en conversaciones de Messenger. */
  messenger?: MessengerCredentials;
  /** 022: presente solo en conversaciones de TikTok. */
  tiktok?: TiktokCredentials;
  /**
   * 024: el envío sale con la etiqueta de agente humano. Lo decide el
   * pre-vuelo (`assertReplyWindow`), no cada canal por su cuenta.
   */
  humanAgentTag?: boolean;
};

/**
 * 024 — La puerta de la ventana para los canales con extensión humana
 * (Instagram y Messenger). Devuelve si el envío lleva la etiqueta.
 *
 * - Dentro de la ventana normal escribe cualquiera.
 * - Después, y hasta el tope de la extensión, solo una persona, con la
 *   etiqueta. La IA no: Meta reserva esa etiqueta a agentes humanos.
 * - Pasado el tope (o sin ningún mensaje del cliente) no escribe nadie, y se
 *   dice aquí en vez de dejar que la plataforma rechace el envío con un error
 *   que el operador no entiende.
 */
function assertReplyWindow(
  conversation: SendTarget["conversation"],
  aiGenerated: boolean
): boolean {
  const w = replyWindow(conversation.channel, conversation.lastInboundAt);
  if (!w.operatorOpen) {
    throw new SendError("window_closed", windowClosedMessage(conversation.channel));
  }
  if (aiGenerated && !w.standardOpen) {
    throw new SendError("window_closed", aiWindowClosedMessage(conversation.channel));
  }
  return w.humanAgentTag;
}

/**
 * Pre-flight común de todo envío por la conversación (008): existencia +
 * tenant, sandbox del Laboratorio (ASERCIÓN DURA, FR-031: jamás toca la API
 * real), ventana de 24 h, credenciales y destinatario.
 */
async function prepareSend(
  conversationId: string,
  organizationId: string,
  /** 024: quién escribe decide si puede usar la extensión humana. */
  aiGenerated: boolean = false
): Promise<SendTarget> {
  const db = getDb();
  const rows = await db
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .where(eq(schema.conversation.id, conversationId))
    .limit(1);
  const row = rows[0];
  if (!row || row.conversation.organizationId !== organizationId) {
    throw new SendError("meta_error", "Conversación no encontrada");
  }

  if (row.conversation.isTest) {
    throw new SendError(
      "sandbox_violation",
      "Conversación de prueba del Laboratorio: el envío real está prohibido"
    );
  }

  // 014: Instagram tiene su propio transporte, su propia ventana y NO tiene
  // plantillas. Se resuelve antes que las credenciales de WhatsApp para no
  // exigirle a una instancia de solo-Instagram un numero conectado.
  if (row.conversation.channel === "instagram") {
    // Una conversacion de un canal apagado puede existir (se apago despues de
    // recibirla): falla claro en vez de intentar un transporte que no aplica.
    if (!isChannelEnabled("instagram")) {
      throw new SendError(
        "not_connected",
        "El canal de Instagram está desactivado en esta instancia"
      );
    }
    const igCreds = await getInstagramCredentialsByOrg(organizationId);
    if (!igCreds) {
      throw new SendError(
        "not_connected",
        "No hay cuenta de Instagram conectada"
      );
    }
    if (igCreds.status === "reconnect_required") {
      throw new SendError(
        "reconnect_required",
        "El token de Instagram expiró: reconecta la cuenta en Configuración"
      );
    }
    const igRecipient = row.contact.waIdentity.startsWith(IG_PREFIX)
      ? row.contact.waIdentity.slice(IG_PREFIX.length)
      : row.contact.waIdentity;
    const humanAgentTag = assertReplyWindow(row.conversation, aiGenerated);
    return {
      humanAgentTag,
      conversation: row.conversation,
      credentials: null,
      // Instagram no pasa por la Graph API de WhatsApp; el campo existe para
      // cumplir el tipo y su camino de envío no lo mira.
      destinatario: { to: igRecipient },
      recipient: igRecipient,
      instagram: igCreds,
    };
  }

  // 017: Messenger, mismo trato que Instagram: transporte propio, ventana
  // propia (con etiqueta fuera de ella) y sin plantillas.
  if (row.conversation.channel === "messenger") {
    if (!isChannelEnabled("messenger")) {
      throw new SendError(
        "not_connected",
        "El canal de Messenger está desactivado en esta instancia"
      );
    }
    const fbCreds = await getMessengerCredentialsByOrg(organizationId);
    if (!fbCreds) {
      throw new SendError(
        "not_connected",
        "No hay página de Facebook conectada"
      );
    }
    if (fbCreds.status === "reconnect_required") {
      throw new SendError(
        "reconnect_required",
        "El token de la página expiró: reconecta Messenger en Configuración"
      );
    }
    const fbRecipient = row.contact.waIdentity.startsWith(FB_PREFIX)
      ? row.contact.waIdentity.slice(FB_PREFIX.length)
      : row.contact.waIdentity;
    const humanAgentTag = assertReplyWindow(row.conversation, aiGenerated);
    return {
      humanAgentTag,
      conversation: row.conversation,
      credentials: null,
      // Messenger tampoco pasa por la Graph API de WhatsApp.
      destinatario: { to: fbRecipient },
      recipient: fbRecipient,
      messenger: fbCreds,
    };
  }

  // 022: TikTok. Transporte propio (Zernio) y los dos límites que ningún otro
  // canal tiene: la ventana no se puede reabrir, y admite un número contado de
  // mensajes desde el último entrante. Los dos se preguntan a las capacidades
  // y se comprueban AQUÍ, antes de llamar a nadie: el envío que la plataforma
  // rechazaría no sale, y falla con un motivo que el operador entiende.
  if (row.conversation.channel === "tiktok") {
    if (!isChannelEnabled("tiktok")) {
      throw new SendError(
        "not_connected",
        "El canal de TikTok está desactivado en esta instancia"
      );
    }
    const ttCreds = await getTiktokCredentialsByOrg(organizationId);
    if (!ttCreds) {
      throw new SendError("not_connected", "No hay cuenta de TikTok conectada");
    }
    if (ttCreds.status === "reconnect_required") {
      throw new SendError(
        "reconnect_required",
        "La llave de Zernio dejó de servir: reconecta TikTok en Configuración"
      );
    }
    if (
      !isWindowOpen(
        row.conversation.lastInboundAt,
        new Date(),
        windowMsFor("tiktok")
      )
    ) {
      throw new SendError("window_closed", windowClosedMessage("tiktok"));
    }
    const enviados = await salientesDesdeElUltimoEntrante(
      organizationId,
      conversationId
    );
    if (!cabeOtroMensaje("tiktok", enviados)) {
      throw new SendError("message_limit", outboundLimitMessage("tiktok"));
    }
    const ttRecipient = row.contact.waIdentity.startsWith(TT_PREFIX)
      ? row.contact.waIdentity.slice(TT_PREFIX.length)
      : row.contact.waIdentity;
    return {
      conversation: row.conversation,
      credentials: null,
      // TikTok tampoco pasa por la Graph API de WhatsApp.
      destinatario: { to: ttRecipient },
      recipient: ttRecipient,
      tiktok: ttCreds,
    };
  }

  // El nucleo no decide la politica: la consulta. WhatsApp exige plantilla
  // fuera de ventana; Instagram etiqueta y sigue; otro canal podria no tener
  // ventana en absoluto.
  // 094: la línea piloto se resuelve por la cuenta ligada al hilo, aunque el
  // transporte global de la instancia use Meta o Chromium para otras líneas.
  let linkedWhatsappAccount: Pick<typeof schema.whatsappWebAccount.$inferSelect, "id" | "phone" | "connector"> | null = null;
  if (row.conversation.channel === "whatsapp" && row.conversation.whatsappWebAccountId) {
    const [account] = await db
      .select({ id: schema.whatsappWebAccount.id, phone: schema.whatsappWebAccount.phone, connector: schema.whatsappWebAccount.connector })
      .from(schema.whatsappWebAccount)
      .where(scoped(
        schema.whatsappWebAccount.organizationId,
        organizationId,
        eq(schema.whatsappWebAccount.id, row.conversation.whatsappWebAccountId)
      ))
      .limit(1);
    if (!account) {
      throw new SendError("not_connected", "La línea WhatsApp de esta conversación ya no está disponible");
    }
    linkedWhatsappAccount = account;
    if (account.connector === "rust") {
      if (!whatsappRustEnabled() || (account.id !== "waweb_rust_pilot" && !lineaWhatsappRustConfigurada(account.id, account.phone))) {
        throw new SendError("not_connected", "La línea sin Chromium está desactivada en el servidor");
      }
      const recipient = row.contact.isGroup
        ? whatsappWebGroupRecipient(true, row.contact.waIdentity)
        : whatsappWebIndividualRecipient(row.contact);
      if (!recipient || (row.contact.isGroup && account.id === "waweb_rust_pilot")) {
        throw new SendError("meta_error", "Este chat no tiene un destino compatible con la línea.");
      }
      if (isWhatsappWebManualOnly(account.id, account.phone) && !canSendOnManualWhatsappLine({
        automated: aiGenerated,
        isGroup: row.contact.isGroup,
        lastInboundAt: row.conversation.lastInboundAt,
      })) {
        throw new SendError("message_limit", WHATSAPP_MANUAL_ONLY_MESSAGE);
      }
      return {
        conversation: row.conversation,
        credentials: null,
        destinatario: { to: recipient },
        recipient,
        whatsappWebAccountId: account.id,
        whatsappConnector: "rust",
      };
    }
  }

  const caps = capabilitiesFor(row.conversation.channel);
  if (
    !usesWhatsappWeb() &&
    caps.windowMs !== null &&
    caps.outsideWindow === "template" &&
    !isWindowOpen(row.conversation.lastInboundAt)
  ) {
    throw new SendError(
      "window_closed",
      windowClosedMessage(row.conversation.channel)
    );
  }

  if (usesWhatsappWeb()) {
    const groupRecipient = whatsappWebGroupRecipient(
      row.contact.isGroup,
      row.contact.waIdentity
    );
    const recipient = row.contact.isGroup
      ? groupRecipient
      : whatsappWebIndividualRecipient(row.contact);
    if (!recipient) {
      throw new SendError(
        "meta_error",
        "El contacto no tiene un número de WhatsApp utilizable"
      );
    }
    let whatsappWebAccountId: string | null = row.conversation.whatsappWebAccountId;
    let whatsappWebAccountPhone: string | null = null;
    if (whatsappWebAccountId) {
      if (!linkedWhatsappAccount) {
        throw new SendError("not_connected", "La línea WhatsApp de esta conversación ya no está disponible");
      }
      whatsappWebAccountPhone = linkedWhatsappAccount.phone;
    } else {
      // Los chats iniciados desde Contactos heredan la única sesión lista. Si
      // hay varias, no se elige una al azar: primero debe ligarse el hilo.
      whatsappWebAccountId = singleReadyWhatsappWebAccount(organizationId);
      if (!whatsappWebAccountId) {
        throw new SendError(
          "not_connected",
          "Esta conversación no tiene una línea asignada. Ábrela desde un mensaje entrante o deja una sola sesión WhatsApp Web activa para asignarla automáticamente."
        );
      }
      await db
        .update(schema.conversation)
        .set({ whatsappWebAccountId, updatedAt: new Date() })
        .where(and(
          eq(schema.conversation.id, conversationId),
          eq(schema.conversation.organizationId, organizationId),
          sql`${schema.conversation.whatsappWebAccountId} is null`
        ));
      row.conversation.whatsappWebAccountId = whatsappWebAccountId;
    }
    if (isWhatsappWebManualOnly(whatsappWebAccountId, whatsappWebAccountPhone) && !canSendOnManualWhatsappLine({
      automated: aiGenerated, isGroup: row.contact.isGroup, lastInboundAt: row.conversation.lastInboundAt,
    })) {
      throw new SendError("message_limit", WHATSAPP_MANUAL_ONLY_MESSAGE);
    }
    return {
      conversation: row.conversation,
      credentials: null,
      destinatario: { to: recipient },
      recipient,
      whatsappWebAccountId,
    };
  }

  if (row.contact.isGroup) {
    throw new SendError(
      "not_connected",
      "Los grupos solo se pueden responder desde una sesión de WhatsApp Web"
    );
  }

  const credentials = await getCredentialsByOrg(organizationId);
  if (!credentials) {
    throw new SendError("not_connected", "No hay número de WhatsApp conectado");
  }
  if (credentials.status === "reconnect_required") {
    throw new SendError(
      "reconnect_required",
      "El token de WhatsApp expiró: reconecta el número en Configuración"
    );
  }

  /**
   * 003 — El destinatario, en el campo que Meta espera para cada forma.
   *
   * Un teléfono va en `to`; un BSUID va en `recipient` con
   * `recipient_type: "individual"`. Se mandaba el BSUID en `to` y Meta
   * respondía 131026, que en la bandeja se lee como si el número del cliente
   * no existiera.
   */
  const destinatario = destinatarioMeta(
    row.contact.phone ? normalizeRecipient(row.contact.phone) : null,
    row.contact.waUserId
  );
  const recipient = destinatario
    ? "to" in destinatario
      ? destinatario.to
      : destinatario.recipient
    : null;
  if (!destinatario || !recipient) {
    throw new SendError(
      "meta_error",
      "El contacto no tiene teléfono ni identidad de WhatsApp utilizable"
    );
  }

  return { conversation: row.conversation, credentials, destinatario, recipient };
}

async function persistOutbound(input: {
  organizationId: string;
  conversationId: string;
  waMessageId: string | null;
  type: string;
  text: string | null;
  /**
   * 014: 'sent' existe porque no todos los canales confirman por webhook.
   * WhatsApp entra como 'pending' y avanza con los `statuses` de Meta;
   * Instagram no manda ese evento salvo que se suscriba aparte, asi que la
   * aceptacion de la plataforma ES la confirmacion. Sin esto el mensaje se
   * queda con el reloj puesto para siempre aunque ya se haya entregado.
   */
  status: "pending" | "sent" | "failed";
  error?: string | null;
  aiGenerated?: boolean;
  origin: "ai" | "operator" | "template" | "automation";
  mediaAssetId?: string | null;
  saleOperationId?: string | null;
  dispatchId?: string | null;
  media?: typeof schema.mediaAsset.$inferSelect | null;
  replyTo?: {
    messageId: string;
    waMessageId: string;
    text: string | null;
    senderName: string | null;
    type: string;
  } | null;
}): Promise<string> {
  const db = getDb();
  if (input.origin === "operator" && input.type !== "text" && input.status !== "failed") await takeHumanControl(input.organizationId, input.conversationId);
  let messageId = newId("message");
  try {
    await db.insert(schema.message).values({
      id: messageId,
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      waMessageId: input.waMessageId,
      direction: "out",
      type: input.type,
      text: input.text,
      status: input.status,
      error: input.error ?? null,
      aiGenerated: input.aiGenerated ?? false,
      origin: input.origin,
      mediaAssetId: input.mediaAssetId ?? null,
      saleOperationId: input.saleOperationId ?? null,
      dispatchId: input.dispatchId ?? null,
      replyToMessageId: input.replyTo?.messageId ?? null,
      replyToWaMessageId: input.replyTo?.waMessageId ?? null,
      replyToText: input.replyTo?.text ?? null,
      replyToSenderName: input.replyTo?.senderName ?? null,
      replyToType: input.replyTo?.type ?? null,
    });
  } catch (error) {
    const cause = (error as { cause?: { code?: string; errno?: number }; code?: string; errno?: number });
    const duplicate = cause.code === "ER_DUP_ENTRY" || cause.errno === 1062 || cause.cause?.code === "ER_DUP_ENTRY" || cause.cause?.errno === 1062;
    if (!duplicate || !input.waMessageId?.startsWith("web:")) throw error;
  }
  const inserted = await db
    .select()
    .from(schema.message)
    .where(eq(schema.message.id, messageId))
    .limit(1);
  let message = inserted[0];
  if (!message && input.waMessageId?.startsWith("web:")) {
    // Un eco del dispositivo puede llegar antes de que termine el envío del CRM.
    const [eco] = await db.select().from(schema.message).where(and(
      eq(schema.message.organizationId, input.organizationId),
      eq(schema.message.conversationId, input.conversationId),
      eq(schema.message.waMessageId, input.waMessageId)
    )).limit(1);
    if (eco?.direction === "out") {
      messageId = eco.id;
      await db.update(schema.message).set({
        type: input.type, text: input.text, status: input.status, origin: input.origin,
        aiGenerated: input.aiGenerated ?? false, mediaAssetId: input.mediaAssetId ?? null,
        saleOperationId: input.saleOperationId ?? null, dispatchId: input.dispatchId ?? null,
        replyToMessageId: input.replyTo?.messageId ?? null,
        replyToWaMessageId: input.replyTo?.waMessageId ?? null,
        replyToText: input.replyTo?.text ?? null,
        replyToSenderName: input.replyTo?.senderName ?? null,
        replyToType: input.replyTo?.type ?? null,
      }).where(and(eq(schema.message.id, eco.id), eq(schema.message.organizationId, input.organizationId)));
      [message] = await db.select().from(schema.message).where(eq(schema.message.id, eco.id)).limit(1);
    }
  }
  if (!message) throw new SendError("whatsapp_web_error", "No se pudo registrar el mensaje enviado.");

  await db
    .update(schema.conversation)
    .set({ lastMessageAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.conversation.id, input.conversationId));

  publish(input.organizationId, {
    type: "message.new",
    data: {
      conversationId: input.conversationId,
      message: serializeMessage(message, input.media ?? null),
    },
  });

  return message.id;
}

/** Envía un mensaje de texto libre por WhatsApp. */
export async function sendText(input: {
  conversationId: string;
  organizationId: string;
  text: string;
  aiGenerated?: boolean;
  /** Tarea programada: se somete a las mismas pausas que el bot. */
  automated?: boolean;
  replyToMessageId?: string;
  /** Automatizaciones de texto guardado, sin generación de IA. */
  origin?: "template" | "automation";
  expectedWhatsappWebAccountId?: string;
  /** Permiso interno exclusivo del aviso de ausencia para la activación vigente. */
  awayActivationId?: string;
  contextToken?: string;
  /** Revalida una guía de Netflix ya consumida justo antes de enviar el código. */
  netflixGuideDelivery?: () => Promise<boolean>;
  actorId?: string;
  /** Operación de venta: evita crear dos salientes correlacionados. */
  saleOperationId?: string;
  /** Respuesta atribuible al despacho que la produjo. */
  dispatchId?: string;
}): Promise<SendResult> {
  if (input.saleOperationId) {
    const [existing] = await getDb()
      .select({ id: schema.message.id })
      .from(schema.message)
      .where(and(
        eq(schema.message.organizationId, input.organizationId),
        eq(schema.message.conversationId, input.conversationId),
        eq(schema.message.saleOperationId, input.saleOperationId),
        eq(schema.message.direction, "out")
      ))
      .limit(1);
    if (existing) return { messageId: existing.id };
  }
  const target = await prepareSend(
    input.conversationId,
    input.organizationId,
    !!(input.aiGenerated || input.automated || input.origin === "template" || input.awayActivationId || input.netflixGuideDelivery)
  );
  const { credentials } = target;
  const canal = target.conversation.channel;
  if (input.expectedWhatsappWebAccountId && target.whatsappWebAccountId !== input.expectedWhatsappWebAccountId) {
    throw new SendError("not_connected", "La línea original del envío cambió");
  }

  let replyTo: NonNullable<Parameters<typeof persistOutbound>[0]["replyTo"]> | null = null;
  if (input.replyToMessageId) {
    if (target.whatsappWebAccountId === "waweb_rust_pilot") {
      throw new SendError("reply_unavailable", "Las respuestas citadas no están disponibles en el piloto.");
    }
    if (
      !usesWhatsappWeb() ||
      target.conversation.channel !== "whatsapp" ||
      !target.whatsappWebAccountId
    ) {
      throw new SendError(
        "reply_unavailable",
        "Las respuestas citadas están disponibles solo en chats vinculados a WhatsApp Web"
      );
    }
    const [quoted] = await getDb()
      .select({
        id: schema.message.id,
        waMessageId: schema.message.waMessageId,
        text: schema.message.text,
        senderName: schema.message.senderName,
        type: schema.message.type,
      })
      .from(schema.message)
      .where(and(
        eq(schema.message.id, input.replyToMessageId),
        eq(schema.message.organizationId, input.organizationId),
        eq(schema.message.conversationId, input.conversationId)
      ))
      .limit(1);
    if (!quoted || !quoted.waMessageId || !parseWhatsappWebMessageId(quoted.waMessageId)) {
      throw new SendError(
        "reply_unavailable",
        "El mensaje citado no pertenece a esta conversación o línea de WhatsApp"
      );
    }
    replyTo = {
      messageId: quoted.id,
      waMessageId: quoted.waMessageId,
      text: quoted.text,
      senderName: quoted.senderName,
      type: quoted.type,
    };
  }
  // Una cita inválida no debe pausar la IA: solo tomamos control cuando la
  // referencia ya pasó la validación de organización y conversación.
  if (!input.aiGenerated && !input.automated && !input.origin && !input.awayActivationId) {
    await takeHumanControl(input.organizationId, input.conversationId, input.actorId);
  }

  // 024: la IA escribe con formato de WhatsApp (y a veces Markdown). En un
  // canal que no lo dibuja se le quitan las marcas ANTES de medir, enviar y
  // guardar: lo que queda en el hilo es lo que el cliente leyó. Lo que escribe
  // una persona no se toca.
  const text =
    input.aiGenerated && capabilitiesFor(canal).textFormat === "plain"
      ? plainSocialText(input.text)
      : input.text;

  // 022: el límite de longitud es del canal. WhatsApp y TikTok lo declaran en
  // caracteres y se comprueba aquí, antes de llamar a nadie; Instagram y
  // Messenger (en bytes) lo siguen comprobando en su propio camino.
  if (capabilitiesFor(canal).maxTextChars !== null && !textFits(canal, text)) {
    throw new SendError("text_too_long", textLimitMessage(canal));
  }

  let waMessageId: string;
  if (canal === "whatsapp" && (input.aiGenerated || input.origin === "template" || input.awayActivationId)) {
    const availability = await getAwaySettings(input.organizationId);
    if (!awayAllowsReply(availability, target.conversation.lastInboundAt, input.awayActivationId, target.conversation.aiResumedAt)) {
      throw new SendError("message_limit", "El negocio está no disponible o este turno es anterior al regreso");
    }
  }
  if (input.aiGenerated && !input.awayActivationId) {
    const allowed = input.netflixGuideDelivery
      ? Boolean(input.contextToken) && await input.netflixGuideDelivery()
      : !(await automationState(input.organizationId, input.conversationId))?.reason;
    if (!allowed || (input.contextToken && input.contextToken !== await automationToken(input.organizationId, input.conversationId))) {
      await auditAutomation(input.organizationId, "stale_turn", input.conversationId);
      throw new SendError("message_limit", "El turno cambió o un humano tomó el control; se descartó la respuesta anterior.");
    }
  }
  try {
    waMessageId = target.instagram
      ? await callInstagramSend(target, text)
      : target.messenger
        ? await callMessengerSend(target, text)
        : target.tiktok
          ? await callTiktokSend(target, text)
      : target.whatsappConnector === "rust"
        ? await sendWhatsappRustText({
            accountId: target.whatsappWebAccountId!,
            recipient: target.recipient,
            text,
            ...(replyTo ? { quote: citaParaRust(replyTo.waMessageId, replyTo.text) ?? undefined } : {}),
          })
      : usesWhatsappWeb()
            ? replyTo
              ? await sendWhatsappWebReply({
                  organizationId: input.organizationId,
                  accountId: target.whatsappWebAccountId!,
                  recipient: target.recipient,
                  waMessageId: replyTo.waMessageId,
                  text,
                })
              : await sendWhatsappWebText(target.whatsappWebAccountId!, target.recipient, text)
            : await callGraphSend(credentials!, {
              messaging_product: "whatsapp",
              ...target.destinatario,
              type: "text",
              text: { body: text },
            });
  } catch (error) {
    if ((usesWhatsappWeb() || target.whatsappConnector === "rust") && error instanceof Error) {
      throw new SendError("whatsapp_web_error", error.message);
    }
    throw error;
  }

  const messageId = await persistOutbound({
    organizationId: input.organizationId,
    conversationId: input.conversationId,
    waMessageId,
    type: "text",
    text,
    // WhatsApp Web ya esperó el resultado remoto; canales con acuse de entrega
    // permanecen pendientes hasta recibir su webhook.
    status: (usesWhatsappWeb() || target.whatsappConnector === "rust") && target.conversation.channel === "whatsapp"
      ? "sent"
      : capabilitiesFor(target.conversation.channel).deliveryReceipts
        ? "pending"
        : "sent",
    aiGenerated: input.aiGenerated,
    origin: input.origin ?? (input.aiGenerated ? "ai" : input.automated ? "automation" : "operator"),
    replyTo,
    saleOperationId: input.saleOperationId,
    dispatchId: input.dispatchId,
  });

  return { messageId };
}

/**
 * 008 — Envía un adjunto de archivo (imagen/video/audio/documento/sticker).
 * El archivo queda ANTES en el volumen local (fuente durable de la preview);
 * si Graph falla tras eso, el mensaje se persiste `failed` (visible en el
 * hilo, nunca se pierde en silencio) y el SendError lleva `messageId`.
 */
export async function sendMediaMessage(input: {
  conversationId: string;
  organizationId: string;
  file: { data: Buffer; mimeType: string; fileName?: string };
  caption?: string;
  sendAsSticker?: boolean;
  replyToMessageId?: string;
}): Promise<SendResult> {
  // Validación previa (FR-007): tipo y tamaño antes de tocar disco o red.
  const kind = validateOutgoing(
    input.file.mimeType,
    input.file.data.byteLength,
    input.sendAsSticker,
    input.sendAsSticker ? isAnimatedWebp(input.file.data) : false
  );

  const target = await prepareSend(input.conversationId, input.organizationId);
  const { credentials } = target;
  if (target.whatsappConnector === "rust" && input.file.data.byteLength > 16 * 1024 * 1024) {
    throw new SendError("meta_error", "Esta línea admite archivos de hasta 16 MB");
  }
  let replyTo: NonNullable<Parameters<typeof persistOutbound>[0]["replyTo"]> | null = null;
  if (input.replyToMessageId) {
    if (
      !input.sendAsSticker ||
      !usesWhatsappWeb() ||
      target.conversation.channel !== "whatsapp" ||
      !target.whatsappWebAccountId
    ) {
      throw new SendError(
        "reply_unavailable",
        "Los stickers citados solo están disponibles en chats vinculados a WhatsApp Web"
      );
    }
    const [quoted] = await getDb()
      .select({
        id: schema.message.id,
        waMessageId: schema.message.waMessageId,
        text: schema.message.text,
        senderName: schema.message.senderName,
        type: schema.message.type,
      })
      .from(schema.message)
      .where(and(
        eq(schema.message.id, input.replyToMessageId),
        eq(schema.message.organizationId, input.organizationId),
        eq(schema.message.conversationId, input.conversationId)
      ))
      .limit(1);
    if (!quoted || !quoted.waMessageId || !parseWhatsappWebMessageId(quoted.waMessageId)) {
      throw new SendError(
        "reply_unavailable",
        "El mensaje citado no pertenece a esta conversación o línea de WhatsApp"
      );
    }
    replyTo = {
      messageId: quoted.id,
      waMessageId: quoted.waMessageId,
      text: quoted.text,
      senderName: quoted.senderName,
      type: quoted.type,
    };
  }
  const sendCaps = capabilitiesFor(target.conversation.channel);
  if (input.sendAsSticker && target.conversation.channel !== "whatsapp") {
    throw new SendError("meta_error", "Los stickers solo se pueden enviar por WhatsApp");
  }
  if (!sendCaps.outboundMedia) {
    throw new SendError(
      "meta_error",
      `Todavía no se pueden enviar adjuntos por ${sendCaps.label}; manda el texto`
    );
  }

  const db = getDb();
  const assetId = newId("mediaAsset");
  const storagePath = await saveMediaFile(
    input.organizationId,
    assetId,
    input.file.data,
    input.file.mimeType
  );
  await db
    .insert(schema.mediaAsset)
    .values({
      id: assetId,
      organizationId: input.organizationId,
      kind,
      mimeType: input.file.mimeType,
      fileName: input.file.fileName ?? null,
      fileSize: input.file.data.byteLength,
      caption: input.caption ?? null,
      storagePath,
      fetchStatus: "available",
    });
  const assetRows = await db
    .select()
    .from(schema.mediaAsset)
    .where(eq(schema.mediaAsset.id, assetId))
    .limit(1);
  const asset = assetRows[0]!;

  try {
    let waMessageId: string;
    if (target.whatsappConnector === "rust") {
      waMessageId = await sendWhatsappRustMedia({
        accountId: target.whatsappWebAccountId!, recipient: target.recipient,
        kind, mimeType: input.file.mimeType, fileName: input.file.fileName,
        caption: input.caption, dataBase64: input.file.data.toString("base64"),
      });
    } else if (usesWhatsappWeb()) {
      waMessageId = await sendWhatsappWebMedia({
        accountId: target.whatsappWebAccountId!,
        recipient: target.recipient,
        data: input.file.data,
        mimeType: input.file.mimeType,
        fileName: input.file.fileName,
        caption: input.caption,
        sendAsSticker: input.sendAsSticker,
        quotedMessageId: replyTo?.waMessageId,
      });
    } else {
      const waMediaId = await uploadGraphMedia(credentials!, input.file);
      await db
        .update(schema.mediaAsset)
        .set({ waMediaId, updatedAt: new Date() })
        .where(eq(schema.mediaAsset.id, assetId));

      const mediaPayload: Record<string, unknown> = { id: waMediaId };
      if (input.caption && kind !== "audio") mediaPayload.caption = input.caption;
      if (kind === "document" && input.file.fileName) {
        mediaPayload.filename = input.file.fileName;
      }
      waMessageId = await callGraphSend(credentials!, {
        messaging_product: "whatsapp",
        ...target.destinatario,
        type: kind,
        [kind]: mediaPayload,
      });
    }

    const messageId = await persistOutbound({
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      waMessageId,
      type: kind,
      text: null,
      status: (usesWhatsappWeb() || target.whatsappConnector === "rust") ? "sent" : "pending",
      origin: "operator",
      mediaAssetId: assetId,
      media: asset,
      replyTo,
    });
    return { messageId };
  } catch (err) {
    let sendErr: SendError;
    if (err instanceof SendError) {
      sendErr = err;
    } else if ((usesWhatsappWeb() || target.whatsappConnector === "rust") && err instanceof Error) {
      sendErr = new SendError("whatsapp_web_error", err.message);
    } else if (err instanceof MetaApiError && err.isAuthError) {
      // Mismo criterio que el texto: SOLO 401/código 190 (fix 2026-08-04).
      await markReconnectRequired(input.organizationId);
      sendErr = new SendError(
        "reconnect_required",
        "El token de WhatsApp expiró: reconecta el número en Configuración"
      );
    } else {
      sendErr = new SendError(
        "upload_failed",
        "No se pudo subir el adjunto a WhatsApp"
      );
    }
    // El contenido NO se pierde: mensaje failed con el asset ya en disco.
    sendErr.messageId = await persistOutbound({
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      waMessageId: null,
      type: kind,
      text: null,
      status: "failed",
      error: sendErr.message,
      origin: "operator",
      mediaAssetId: assetId,
      media: asset,
      replyTo,
    });
    throw sendErr;
  }
}

export type LocationInput = {
  latitude: number;
  longitude: number;
  name?: string;
  address?: string;
};

export type ContactInput = { name: string; phone: string };

/** 008 — Envía una ubicación o contactos (payload estructurado, sin archivo). */
export async function sendStructured(
  input: {
    conversationId: string;
    organizationId: string;
  } & (
    | { kind: "location"; location: LocationInput }
    | { kind: "contacts"; contacts: ContactInput[] }
  )
): Promise<SendResult> {
  const target = await prepareSend(
    input.conversationId,
    input.organizationId
  );
  if (target.whatsappConnector === "rust" && target.whatsappWebAccountId === "waweb_rust_pilot") {
    throw new SendError("meta_error", "La línea piloto no admite mensajes estructurados.");
  }
  // Ubicaciones y contactos son mensajes de WhatsApp: en los demás canales no
  // hay credenciales de WhatsApp que usar y Graph los rechazaría.
  if (!target.credentials && !usesWhatsappWeb()) {
    throw new SendError(
      "meta_error",
      "Este canal no admite ubicaciones ni contactos; manda el texto"
    );
  }

  if (input.kind === "contacts" && usesWhatsappWeb() && input.contacts.length > 1) {
    throw new SendError(
      "meta_error",
      "En WhatsApp Web comparte una tarjeta de contacto por envío"
    );
  }

  let savedContacts: ContactInput[] | null = null;
  if (input.kind === "contacts") {
    try {
      savedContacts = await Promise.all(
        input.contacts.map((contact) =>
          saveWhatsappContactCard(input.organizationId, contact)
        )
      );
    } catch (error) {
      throw new SendError(
        "meta_error",
        error instanceof Error ? error.message : "No se pudo guardar el contacto"
      );
    }
  }

  const payload =
    input.kind === "location"
      ? { type: "location", location: input.location }
      : {
          type: "contacts",
          contacts: savedContacts!.map((c) => ({
            name: { formatted_name: c.name, first_name: c.name },
            phones: [{ phone: c.phone, type: "CELL" }],
          })),
        };

  let waMessageId: string;
  if (target.whatsappConnector === "rust") {
    const structured = input.kind === "location"
      ? { kind: "location" as const, ...input.location }
      : { kind: "contact" as const, ...savedContacts![0]! };
    waMessageId = await sendWhatsappRustStructured({
      accountId: target.whatsappWebAccountId!, recipient: target.recipient, structured,
    });
  } else if (usesWhatsappWeb()) {
    if (input.kind === "contacts") {
      const contact = savedContacts![0]!;
      try {
        waMessageId = await sendWhatsappWebContact({
          accountId: target.whatsappWebAccountId!,
          recipient: target.recipient,
          name: contact.name,
          phone: contact.phone,
        });
      } catch (error) {
        throw new SendError(
          "whatsapp_web_error",
          `El contacto quedó guardado en el CRM, pero no se pudo compartir: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    } else {
      waMessageId = await sendWhatsappWebLocation({
        accountId: target.whatsappWebAccountId!,
        recipient: target.recipient,
        latitude: input.location.latitude,
        longitude: input.location.longitude,
        name: input.location.name,
        address: input.location.address,
      });
    }
  } else {
    waMessageId = await callGraphSend(target.credentials!, {
      messaging_product: "whatsapp",
      ...target.destinatario,
      ...payload,
    });
  }

  const db = getDb();
  const assetId = newId("mediaAsset");
  await db
    .insert(schema.mediaAsset)
    .values({
      id: assetId,
      organizationId: input.organizationId,
      kind: input.kind,
      payload: input.kind === "location" ? input.location : savedContacts,
      fetchStatus: "available",
    });
  const assetRows = await db
    .select()
    .from(schema.mediaAsset)
    .where(eq(schema.mediaAsset.id, assetId))
    .limit(1);
  const asset = assetRows[0]!;

  const messageId = await persistOutbound({
    organizationId: input.organizationId,
    conversationId: input.conversationId,
    waMessageId,
    type: input.kind,
    text: null,
    status: target.whatsappConnector === "rust" ? "sent" : "pending",
    origin: "operator",
    mediaAssetId: asset.id,
    media: asset,
  });
  return { messageId };
}

/** Llama a Graph /messages y traduce errores de Meta a SendError. */
export async function callGraphSend(
  credentials: Credentials,
  payload: unknown
): Promise<string> {
  try {
    const res = await graphRequest<{ messages?: { id: string }[] }>(
      `${credentials.phoneNumberId}/messages`,
      { method: "POST", token: credentials.token, body: payload }
    );
    const id = res.messages?.[0]?.id;
    if (!id) throw new SendError("meta_error", "Meta no devolvió ID de mensaje");
    return id;
  } catch (err) {
    if (err instanceof MetaApiError) {
      if (err.isAuthError) {
        await markReconnectRequired(credentials.organizationId);
        throw new SendError(
          "reconnect_required",
          "El token de WhatsApp expiró: reconecta el número en Configuración"
        );
      }
      if (err.status === 0 || err.status >= 500) {
        throw new SendError("meta_unavailable", "Meta no está disponible ahora");
      }
      throw new SendError("meta_error", err.message);
    }
    throw err;
  }
}


/**
 * 014 — Envío por el canal de Instagram. Traduce los fallos al mismo
 * vocabulario de SendError que ya usa WhatsApp, para que la bandeja no tenga
 * que aprender un idioma por plataforma.
 */
async function callInstagramSend(
  target: SendTarget,
  text: string
): Promise<string> {
  const creds = target.instagram!;

  const caps = capabilitiesFor("instagram");
  if (!textFits("instagram", text)) {
    throw new SendError(
      "meta_error",
      `${caps.label} no acepta mensajes de más de ${caps.maxTextBytes} bytes: acorta el texto`
    );
  }

  // Instagram no tiene plantillas: fuera de la ventana de 24 h la única vía
  // es la etiqueta de agente humano (hasta 7 días). 024: quién puede usarla
  // lo decidió ya el pre-vuelo.
  const humanAgentTag = target.humanAgentTag ?? false;

  try {
    const res = await sendInstagramText({
      credentials: creds,
      recipient: target.recipient,
      threadRef: target.conversation.channelThreadRef,
      text,
      humanAgentTag,
    });
    return res.platformMessageId;
  } catch (err) {
    if (err instanceof MetaApiError) {
      if (err.isAuthError) {
        await markInstagramReconnectRequired(creds.organizationId);
        throw new SendError(
          "reconnect_required",
          "El token de Instagram expiró o fue revocado: reconecta la cuenta"
        );
      }
      if (err.status === 0 || err.status >= 500) {
        throw new SendError(
          "meta_unavailable",
          "Instagram no está disponible en este momento; intenta de nuevo"
        );
      }
      throw new SendError("meta_error", err.message);
    }
    throw err;
  }
}

/**
 * 017 — Envío por el canal de Messenger. Mismo vocabulario de SendError que
 * WhatsApp e Instagram: la bandeja no aprende un idioma por plataforma.
 */
async function callMessengerSend(
  target: SendTarget,
  text: string
): Promise<string> {
  const creds = target.messenger!;

  const caps = capabilitiesFor("messenger");
  if (!textFits("messenger", text)) {
    throw new SendError(
      "meta_error",
      `${caps.label} no acepta mensajes de más de ${caps.maxTextBytes} bytes: acorta el texto`
    );
  }

  // Messenger no tiene plantillas: fuera de la ventana de 24 h la única vía
  // es la etiqueta de agente humano (hasta 7 días). 024: quién puede usarla
  // lo decidió ya el pre-vuelo.
  const humanAgentTag = target.humanAgentTag ?? false;

  try {
    const res = await sendMessengerText({
      credentials: creds,
      recipient: target.recipient,
      // Zernio responde dentro de SU conversación, no al PSID: sin esta
      // referencia el envío no tiene a dónde ir.
      threadRef: target.conversation.channelThreadRef,
      text,
      humanAgentTag,
    });
    return res.platformMessageId;
  } catch (err) {
    if (err instanceof MetaApiError) {
      if (err.isAuthError) {
        await markMessengerReconnectRequired(creds.organizationId);
        throw new SendError(
          "reconnect_required",
          "El token de la página expiró o fue revocado: reconecta Messenger"
        );
      }
      if (err.status === 0 || err.status >= 500) {
        throw new SendError(
          "meta_unavailable",
          "Messenger no está disponible en este momento; intenta de nuevo"
        );
      }
      throw new SendError("meta_error", err.message);
    }
    throw err;
  }
}

/**
 * 022 — Envío por el canal de TikTok. Mismo vocabulario de SendError que los
 * demás canales. La ventana y el tope ya se comprobaron en `prepareSend`.
 */
async function callTiktokSend(target: SendTarget, text: string): Promise<string> {
  const creds = target.tiktok!;

  try {
    const res = await sendTiktokText({
      credentials: creds,
      // Zernio responde dentro de SU conversación: sin esta referencia el
      // envío no tiene a dónde ir.
      threadRef: target.conversation.channelThreadRef,
      text,
    });
    return res.platformMessageId;
  } catch (err) {
    if (err instanceof MetaApiError) {
      if (err.isAuthError) {
        await markTiktokReconnectRequired(creds.organizationId);
        throw new SendError(
          "reconnect_required",
          "La llave de Zernio expiró o fue revocada: reconecta TikTok"
        );
      }
      if (err.status === 0 || err.status >= 500) {
        throw new SendError(
          "meta_unavailable",
          "TikTok no está disponible en este momento; intenta de nuevo"
        );
      }
      throw new SendError("meta_error", err.message);
    }
    throw err;
  }
}
