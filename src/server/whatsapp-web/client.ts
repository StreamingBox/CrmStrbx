import path from "node:path";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import QRCode from "qrcode";
import {
  Client,
  LocalAuth,
  MessageMedia,
  type Message,
} from "whatsapp-web.js";
import * as whatsappWeb from "whatsapp-web.js";
import { getEnv } from "@/lib/env";
import {
  listWhatsappWebAccounts,
  getWhatsappWebAccount,
  saveWhatsappWebAccountIdentity,
  setWhatsappWebAccountAutoConnect,
} from "./accounts";
import { isWhatsappWebAccountSuspended, isWhatsappWebManualOnly, requiresWhatsappSessionReview, whatsappSuspensionMessage, WHATSAPP_SUSPENSION_MESSAGE } from "./suspension";
import { normalizeMx } from "@/lib/meta/client";
import { normalizeWhatsappMessageReactions } from "@/lib/whatsapp-reactions";
import {
  installWhatsappWebCompatibility,
  whatsappWebMessageId,
} from "./compatibility";
import { downloadWebFileWithRetries, incomingWebFile, webMediaKind as mediaKind } from "./media";
import { whatsappWebMessageText } from "./content";
import {
  ensureWhatsappWebGroupConversation,
  ingestInboundMessage,
  ingestManualOutboundMessage,
  syncWhatsappWebUnreadCount,
  ingestWhatsappWebMessageEdit,
  ingestWhatsappWebMessageRevocation,
  restoreEmptyWhatsappWebMessageText,
  type WhatsappReplySnapshot,
  type MediaInput,
} from "@/server/inbox/ingest";
import {
  isWhatsappGroupJid,
  whatsappGroupName,
} from "@/lib/whatsapp-groups";
import { cacheWhatsappProfilePicture } from "./profile-pictures";
import { knownWhatsappWebMessages, prioritizeWhatsappChats } from "./history";
import { reconcileWhatsappEcho } from "./echo";
import { ensureAssetAvailable } from "@/server/whatsapp/media";
import { isWhatsappSystemNotice as systemNotice, type WhatsappHistoryState } from "@/lib/whatsapp-history";

function isWhatsappSystemNotice(message: Parameters<typeof systemNotice>[0]) {
  return systemNotice(message, (process.env.WHATSAPP_WEB_SYSTEM_SENDERS ?? "").split(",").map((sender) => sender.trim()).filter(Boolean));
}
import { WHATSAPP_MESSAGE_DELETE_WINDOW_MS } from "@/lib/whatsapp-message-actions";
import { readWhatsappHistorySnapshot, recoverConversationHistory } from "./conversation-history";
import { applyStatusUpdate } from "@/server/inbox/status";
import { getLatestInboundWhatsappMessageIds } from "@/server/inbox/read-receipts";
import {
  lineasWhatsappRust,
  markWhatsappRustChatRead,
  whatsappRustAccountConfigured,
} from "@/server/whatsapp-rust/client";
import { claveMensajeWhatsappRust } from "@/server/whatsapp-rust/identidad";

export type WhatsappWebState =
  | "disabled"
  | "disconnected"
  | "starting"
  | "qr"
  | "ready"
  | "auth_failure";

export type WhatsappWebSnapshot = {
  id: string;
  enabled: boolean;
  manualOnly?: boolean;
  state: WhatsappWebState;
  qrDataUrl: string | null;
  phone: string | null;
  name: string | null;
  error: string | null;
};

export type WhatsappWebSyncStatus = {
  state: "idle" | "running" | "completed" | "failed";
  startedAt: string | null;
  finishedAt: string | null;
  accounts: number;
  chatsFound: number;
  chatsProcessed: number;
  messagesChecked: number;
  errors: number;
  error: string | null;
  historyState?: WhatsappHistoryState;
  historyRequested?: boolean;
};

type WhatsappWebSyncJob = WhatsappWebSyncStatus & { organizationId: string };

type Runtime = {
  soloHistorial?: boolean;
  accountId: string;
  client: Client | null;
  organizationId: string | null;
  autoStart: boolean;
  state: WhatsappWebState;
  qrDataUrl: string | null;
  phone: string | null;
  name: string | null;
  error: string | null;
  crmOutboundIds: Set<string>;
  crmEditIds: Set<string>;
  pendingSends: Set<Promise<string>>;
  healthCheckTimer: ReturnType<typeof setInterval> | null;
  startupTimer: ReturnType<typeof setTimeout> | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  reconnectAttempts: number;
  readySetupClient: Client | null;
  healthCheckInProgress: boolean;
  initialSyncClient: Client | null;
  /** WhatsApp Web puede mostrar el mismo contacto como teléfono o como LID. */
  webChatIdsByPhone: Map<string, string>;
};

export type WhatsappWebChatState = {
  available: boolean;
  reason?: string;
  archived?: boolean;
  muted?: boolean;
  pinned?: boolean;
  blocked?: boolean;
  savedContact?: boolean;
};

export type WhatsappWebChatAction =
  | "toggleArchive"
  | "mute8Hours"
  | "muteOneWeek"
  | "muteForever"
  | "unmute"
  | "togglePin"
  | "markRead"
  | "markUnread"
  | "toggleBlock"
  | "addContact"
  | "clear"
  | "delete";

/**
 * Ejecuta el bloqueo directamente sobre el modelo real del chat. Los handlers
 * handleBlock/handleUnblock de WhatsApp Web son callbacks de UI: abren un
 * diálogo y esperan un chat/contacto con una forma distinta a la del CRM.
 * Conserva el resolver antiguo cuando el bundle aún lo incluya.
 */
async function setWhatsappWebContactBlocked(
  client: Client,
  chatId: string,
  blocked: boolean
): Promise<void> {
  const page = (client as unknown as {
    pupPage?: {
      evaluate<T>(
        fn: (id: string, nextBlocked: boolean) => Promise<T>,
        id: string,
        nextBlocked: boolean
      ): Promise<T>;
    };
  }).pupPage;
  if (!page) throw new Error("El navegador de WhatsApp no está disponible");

  await page.evaluate(async (id, nextBlocked) => {
    const scope = globalThis as unknown as { require(name: string): unknown };
    const collections = scope.require("WAWebCollections") as {
      Chat: { get: (wid: unknown) => { contact?: unknown } | undefined };
    };
    const widFactory = scope.require("WAWebWidFactory") as {
      createWid: (chatId: string) => unknown;
    };
    const chat = collections.Chat.get(widFactory.createWid(id));
    if (!chat?.contact) throw new Error("WhatsApp no encontró el contacto del chat");

    const modules = scope.require("WAWebBlockContactUtils") as {
      getContactToBlockOnlyUseIfNoAssociatedChat?: (contact: unknown, source: string) => unknown;
    };
    const resolver = modules.getContactToBlockOnlyUseIfNoAssociatedChat;
    const contact = typeof resolver === "function"
      ? resolver(chat.contact, "ChatListBlock")
      : chat.contact;
    const actions = scope.require("WAWebBlockContactAction") as {
      blockContact: (options: { contact: unknown; blockEntryPoint: string }) => Promise<unknown>;
      unblockContact: (contact: unknown, blockEntryPoint: string) => Promise<unknown>;
    };
    if (nextBlocked) {
      await actions.blockContact({ contact, blockEntryPoint: "ChatListBlock" });
    } else {
      await actions.unblockContact(contact, "ChatListBlock");
    }
  }, chatId, blocked);
}

const globalForWhatsappWeb = globalThis as unknown as {
  __strbxWhatsappWeb?: Map<string, Runtime>;
  __strbxWhatsappWebSyncJobs?: Map<string, WhatsappWebSyncJob>;
  __strbxWhatsappWebConversationSyncJobs?: Map<string, WhatsappWebSyncJob>;
  __strbxWhatsappWebMigrationJobs?: Map<string, WhatsappWebSyncJob>;
};

const LEGACY_ACCOUNT_ID = "strbx-crm";

function runtimes(): Map<string, Runtime> {
  const existing = globalForWhatsappWeb.__strbxWhatsappWeb as unknown;
  if (existing instanceof Map) return existing;

  const sessions = new Map<string, Runtime>();
  // Durante un hot reload se conserva la sesión única del CRM anterior y se
  // incorpora como la cuenta principal, sin perder su Client en memoria.
  if (existing && typeof existing === "object" && "client" in existing) {
    const legacy = existing as Runtime;
    legacy.accountId = LEGACY_ACCOUNT_ID;
    sessions.set(LEGACY_ACCOUNT_ID, legacy);
  }
  globalForWhatsappWeb.__strbxWhatsappWeb = sessions;
  return sessions;
}

function runtime(accountId: string): Runtime {
  const sessions = runtimes();
  let current = sessions.get(accountId);
  if (!current) {
    current = {
      accountId,
      client: null,
      organizationId: null,
      autoStart: true,
      state: "disconnected",
      qrDataUrl: null,
      phone: null,
      name: null,
      error: null,
      crmOutboundIds: new Set(),
      crmEditIds: new Set(),
      pendingSends: new Set(),
      healthCheckTimer: null,
      startupTimer: null,
      reconnectTimer: null,
      reconnectAttempts: 0,
      readySetupClient: null,
      healthCheckInProgress: false,
      initialSyncClient: null,
      webChatIdsByPhone: new Map(),
    };
    sessions.set(accountId, current);
  }
  current.crmEditIds ??= new Set();
  current.healthCheckTimer ??= null;
  current.startupTimer ??= null;
  current.reconnectTimer ??= null;
  current.reconnectAttempts ??= 0;
  current.readySetupClient ??= null;
  current.healthCheckInProgress ??= false;
  current.initialSyncClient ??= null;
  return current;
}

let whatsappInitialSyncQueue: Promise<void> = Promise.resolve();

function clearWhatsappRuntimeTimers(current: Runtime) {
  if (current.healthCheckTimer) clearInterval(current.healthCheckTimer);
  if (current.startupTimer) clearTimeout(current.startupTimer);
  if (current.reconnectTimer) clearTimeout(current.reconnectTimer);
  current.healthCheckTimer = null;
  current.startupTimer = null;
  current.reconnectTimer = null;
  current.healthCheckInProgress = false;
}

const MAX_WHATSAPP_RECONNECT_ATTEMPTS = 3;

function scheduleWhatsappReconnect(current: Runtime, client: Client, reason: string) {
  if (current.client !== client || !current.organizationId) return;
  if (isWhatsappWebManualOnly(current.accountId, current.phone)) {
    stopWhatsappSession(current, client, reason, isWhatsappWebAccountSuspended(current.accountId, current.phone) || requiresWhatsappSessionReview(reason));
    return;
  }
  if (!current.autoStart) return;
  if (isWhatsappWebAccountSuspended(current.accountId, current.phone) || requiresWhatsappSessionReview(reason)) {
    stopWhatsappSession(current, client, reason);
    return;
  }
  if (current.reconnectAttempts >= MAX_WHATSAPP_RECONNECT_ATTEMPTS) {
    stopWhatsappSession(current, client, `No se recuperó la conexión tras ${MAX_WHATSAPP_RECONNECT_ATTEMPTS} reintentos: ${reason}`, false);
    return;
  }

  if (current.healthCheckTimer) clearInterval(current.healthCheckTimer);
  current.healthCheckTimer = null;
  if (current.startupTimer) clearTimeout(current.startupTimer);
  current.startupTimer = null;
  current.client = null;
  current.readySetupClient = null;
  current.initialSyncClient = null;
  current.state = "disconnected";
  current.qrDataUrl = null;
  current.error = reason;
  void client.destroy().catch(() => {});
  if (current.reconnectTimer) return;

  const delayMs = Math.min(60_000, 3_000 * 2 ** Math.min(current.reconnectAttempts, 4));
  current.reconnectAttempts += 1;
  const accountId = current.accountId;
  const organizationId = current.organizationId;
  console.warn("[whatsapp-web] reintento automático programado", {
    accountId,
    delaySeconds: Math.round(delayMs / 1000),
    reason,
  });
  current.reconnectTimer = setTimeout(() => {
    current.reconnectTimer = null;
    if (!current.autoStart || current.organizationId !== organizationId || current.client) return;
    void startWhatsappWeb(organizationId, accountId).catch((error: unknown) => {
      current.error = errorMessage(error);
      console.error("[whatsapp-web] falló el reintento automático", { accountId, error: current.error });
    });
  }, delayMs);
}

function stopWhatsappSession(current: Runtime, client: Client, reason: string, reviewRequired = true) {
  if (current.client !== client) return;
  clearWhatsappRuntimeTimers(current);
  current.autoStart = false;
  current.client = null;
  current.readySetupClient = null;
  current.initialSyncClient = null;
  current.state = reviewRequired ? "auth_failure" : "disconnected";
  current.error = reviewRequired
    ? `WhatsApp requiere revisar esta sesión (${reason}). La reconexión automática está detenida.`
    : `Se interrumpió la conexión (${reason}). Comprueba WhatsApp en el teléfono antes de volver a conectar desde Ajustes.`;
  current.qrDataUrl = null;
  console.warn("[whatsapp-web] sesión detenida", { accountId: current.accountId, reason, reviewRequired });
  if (current.organizationId) {
    void setWhatsappWebAccountAutoConnect(current.organizationId, current.accountId, false)
      .catch(() => console.error("[whatsapp-web] no se pudo persistir la pausa de reconexión", { accountId: current.accountId }));
  }
  void client.destroy().catch(() => {});
}

function startWhatsappHealthCheck(current: Runtime, client: Client) {
  if (current.healthCheckTimer) clearInterval(current.healthCheckTimer);
  // La sesión anterior solo lee el historial durante la migración. Una lectura
  // larga puede bloquear CDP y no debe destruir el perfil que estamos recuperando.
  if (current.soloHistorial) return;
  let transientSince: number | null = null;
  current.healthCheckTimer = setInterval(() => {
    if (current.client !== client || current.state !== "ready" || current.healthCheckInProgress) return;
    current.healthCheckInProgress = true;
    void (async () => {
      const browserClient = client as Client & {
        pupBrowser?: { isConnected?: () => boolean };
        pupPage?: { isClosed?: () => boolean };
      };
      if (browserClient.pupBrowser?.isConnected?.() === false) {
        scheduleWhatsappReconnect(current, client, "Chromium se cerró inesperadamente");
        return;
      }
      if (browserClient.pupPage?.isClosed?.() === true) {
        scheduleWhatsappReconnect(current, client, "La página de WhatsApp Web se cerró inesperadamente");
        return;
      }
      const state = await client.getState();
      if (current.client !== client) return;
      if (state === "CONNECTED") {
        if (transientSince !== null) {
          console.info("[whatsapp-web] conexión recuperada sin reiniciar el navegador", { accountId: current.accountId });
        }
        transientSince = null;
        return;
      }
      // WhatsApp conserva el mismo navegador durante estos estados de red.
      // Un chequeo aislado no debe destruir una sesión que puede recuperarse.
      if (["OPENING", "PAIRING", "TIMEOUT"].includes(String(state))) {
        if (transientSince === null) {
          transientSince = Date.now();
          console.warn("[whatsapp-web] esperando recuperación de la conexión", { accountId: current.accountId, state: String(state) });
        }
        if (Date.now() - transientSince < 120_000) return;
      }
      const detail = `WhatsApp Web dejó de estar conectado (${String(state)})`;
      if (requiresWhatsappSessionReview(state)) {
        stopWhatsappSession(current, client, String(state));
      } else {
        scheduleWhatsappReconnect(current, client, detail);
      }
    })().catch((error: unknown) => {
      scheduleWhatsappReconnect(current, client, `Falló la comprobación de WhatsApp Web: ${errorMessage(error)}`);
    }).finally(() => {
      current.healthCheckInProgress = false;
    });
  }, 30_000);
}

function queueInitialWhatsappSync(current: Runtime, client: Client, accountId: string) {
  if (current.initialSyncClient === client) return;
  current.initialSyncClient = client;
  const sync = async () => {
    if (current.client !== client || current.state !== "ready") return;
    const chats = await client.getChats();
    if (current.client !== client) return;
    await syncWhatsappWebGroups(current, client, chats).catch((error: unknown) => {
      console.warn("[whatsapp-web] no se pudieron sincronizar los grupos", { accountId, error: errorMessage(error) });
    });
    await syncWhatsappWebUnreadCounts(current, client, chats).catch((error: unknown) => {
      console.warn("[whatsapp-web] no se pudieron sincronizar los no leídos", { accountId, error: errorMessage(error) });
    });
    if (current.client === client) await syncWhatsappWebProfilePictures(current, client, chats);
  };
  const queued = whatsappInitialSyncQueue.then(sync, sync);
  whatsappInitialSyncQueue = queued.catch((error: unknown) => {
    console.warn("[whatsapp-web] no se pudo completar la revisión inicial", { accountId, error: errorMessage(error) });
  });
}

export function whatsappWebEnabled(): boolean {
  return process.env.WHATSAPP_TRANSPORT === "web" &&
    process.env.WHATSAPP_WEB_ENABLED !== "off";
}

export function whatsappWebSnapshot(accountId: string, knownPhone?: string | null): WhatsappWebSnapshot {
  const suspended = isWhatsappWebAccountSuspended(accountId, knownPhone ?? runtime(accountId).phone);
  const enabled = whatsappWebEnabled() && !suspended;
  const current = runtime(accountId);
  return {
    id: accountId,
    enabled,
    manualOnly: isWhatsappWebManualOnly(accountId, knownPhone ?? current.phone),
    state: enabled ? current.state : "disabled",
    qrDataUrl: enabled ? current.qrDataUrl : null,
    phone: enabled ? current.phone : null,
    name: enabled ? current.name : null,
    error: suspended ? whatsappSuspensionMessage() : enabled ? current.error : null,
  };
}

export function whatsappWebSnapshots(): WhatsappWebSnapshot[] {
  return [...runtimes().keys()].map((accountId) => whatsappWebSnapshot(accountId));
}

function whatsappWebSyncJobs(): Map<string, WhatsappWebSyncJob> {
  globalForWhatsappWeb.__strbxWhatsappWebSyncJobs ??= new Map();
  return globalForWhatsappWeb.__strbxWhatsappWebSyncJobs;
}

function syncStatus(job?: WhatsappWebSyncJob): WhatsappWebSyncStatus {
  if (!job) {
    return {
      state: "idle",
      startedAt: null,
      finishedAt: null,
      accounts: 0,
      chatsFound: 0,
      chatsProcessed: 0,
      messagesChecked: 0,
      errors: 0,
      error: null,
    };
  }
  const { organizationId: _organizationId, ...status } = job;
  return { ...status };
}

export function whatsappWebSyncStatus(organizationId: string): WhatsappWebSyncStatus {
  return syncStatus(whatsappWebSyncJobs().get(organizationId));
}

function conversationSyncJobs() {
  globalForWhatsappWeb.__strbxWhatsappWebConversationSyncJobs ??= new Map();
  return globalForWhatsappWeb.__strbxWhatsappWebConversationSyncJobs;
}

export function whatsappWebConversationSyncStatus(organizationId: string, conversationId: string) {
  return syncStatus(conversationSyncJobs().get(`${organizationId}:${conversationId}`));
}

export function startWhatsappWebConversationSync(input: {
  organizationId: string; conversationId: string; accountId: string;
  identity: string; phone: string | null; isGroup: boolean;
}): { sync: WhatsappWebSyncStatus } | { error: "not_ready" | "busy" } {
  const current = runtimes().get(input.accountId);
  if (!whatsappWebEnabled() || !current || current.organizationId !== input.organizationId
    || isWhatsappWebAccountSuspended(input.accountId)
    || current.state !== "ready" || !current.client) return { error: "not_ready" };
  const jobs = conversationSyncJobs();
  const key = `${input.organizationId}:${input.conversationId}`;
  const previous = jobs.get(key);
  if (previous?.state === "running") return { sync: syncStatus(previous) };
  for (const [id, job] of jobs) {
    if (job.finishedAt && Date.parse(job.finishedAt) < Date.now() - 5 * 60_000) jobs.delete(id);
  }
  if ([...jobs.values()].filter((job) => job.organizationId === input.organizationId && job.state === "running").length >= 2) {
    return { error: "busy" };
  }
  const job: WhatsappWebSyncJob = { ...syncStatus(), organizationId: input.organizationId,
    state: "running", startedAt: new Date().toISOString(), accounts: 1, chatsFound: 1 };
  jobs.set(key, job);
  const client = current.client;
  void (async () => {
    try {
      const chatId = input.isGroup ? input.identity : await resolveWebChatId(current, client,
        whatsappWebRecipient(input.identity, input.phone, input.isGroup));
      const limit = 500;
      const history = await recoverConversationHistory({
        limit,
        key: serializedWebMessageId,
        request: () => typeof client.syncHistory === "function" ? client.syncHistory(chatId) : Promise.resolve(false),
        inspect: async () => client.pupPage
          ? client.pupPage.evaluate(readWhatsappHistorySnapshot, chatId)
          : { transferComplete: null, transferType: null },
        load: async (cachedOnly) => {
          if (current.client !== client || current.state !== "ready") throw new Error("Sesión desconectada");
          const chat = await client.getChatById(chatId);
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            return await Promise.race([
              chat.fetchMessages({ limit: cachedOnly ? 0 : limit }),
              new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error("Historial pendiente")), 12_000); }),
            ]);
          } finally { if (timer) clearTimeout(timer); }
        },
        onProgress: (count) => { job.messagesChecked = count; },
      });
      const chat = await client.getChatById(chatId);
      job.messagesChecked = await importWhatsappChatHistory(current, client, chat, limit, history.messages);
      job.historyState = history.historyState;
      job.historyRequested = history.historyRequested;
      await syncWhatsappWebChatUnreadCount(current, client, chat);
      job.chatsProcessed = 1;
      job.state = "completed";
    } catch {
      job.errors = 1; job.state = "failed";
      job.error = "No se pudo actualizar este chat. Revisa que su línea de WhatsApp siga conectada.";
    } finally { job.finishedAt = new Date().toISOString(); }
  })();
  return { sync: syncStatus(job) };
}

/** Importa el historial disponible y conserva un punto de recuperación por chat. */
export function sincronizarHistorialMigracion(organizationId: string, accountId: string): WhatsappWebSyncStatus | null {
  const current = runtimes().get(accountId);
  if (!current || current.organizationId !== organizationId || current.state !== "ready" || !current.client) return null;
  globalForWhatsappWeb.__strbxWhatsappWebMigrationJobs ??= new Map();
  const jobs = globalForWhatsappWeb.__strbxWhatsappWebMigrationJobs;
  const key = `${organizationId}:${accountId}`;
  const previous = jobs.get(key);
  if (previous?.state === "running") return syncStatus(previous);
  const job: WhatsappWebSyncJob = {
    organizationId, state: "running", startedAt: new Date().toISOString(), finishedAt: null,
    accounts: 1, chatsFound: 0, chatsProcessed: 0, messagesChecked: 0, errors: 0, error: null,
  };
  jobs.set(key, job);
  const client = current.client;
  void (async () => {
    try {
      const dir = path.join(path.dirname(process.env.WHATSAPP_WEB_DATA_PATH || "/data/whatsapp-web"), "whatsapp-migration");
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const archivo = path.join(dir, createHash("sha256").update(key).digest("hex") + ".jsonl");
      let contenido = "";
      try { contenido = await readFile(archivo, "utf8"); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      const terminados = new Set<string>(contenido.split("\n").filter(Boolean).map((linea) => JSON.parse(linea) as string));
      const chats = prioritizeWhatsappChats(await client.getChats()).sort((a, b) => Number(a.isGroup) - Number(b.isGroup));
      job.chatsFound = chats.length;
      if (!chats.length) throw new Error("WhatsApp todavía no ha cargado los chats");
      await syncWhatsappWebGroups(current, client, chats);
      const pendientes = chats.filter((chat) => !terminados.has(chat.id._serialized));
      job.chatsProcessed = chats.length - pendientes.length;
      const procesarCola = async (cola: typeof pendientes, concurrencia: number) => {
      let next = 0;
      const worker = async () => {
        for (;;) {
          const chat = cola[next++];
          if (!chat) return;
          if (current.client !== client || current.state !== "ready") throw new Error("Sesión desconectada");
          let completado = false;
          for (let intento = 0; intento < 3 && !completado; intento++) {
            let etapa: "lectura_historial" | "contador_no_leidos" | "checkpoint" = "lectura_historial";
            try {
              const seen = new Set<string>();
              const compartido: { valor?: ContextoChatHistorico } = {};
              for await (const messages of paginasHistorialMigracion(client, chat.id._serialized)) {
                const fresh = messages.filter((message) => !seen.has(serializedWebMessageId(message)));
                for (let offset = 0; offset < fresh.length; offset += 250) {
                  const batch = fresh.slice(offset, offset + 250);
                  job.messagesChecked += await importWhatsappChatHistory(current, client, chat, batch.length, batch, false, compartido);
                  for (const message of batch) seen.add(serializedWebMessageId(message));
                }
              }
              // El contador es metadato auxiliar. Un error al sincronizarlo no
              // debe invalidar el historial que ya quedó importado.
              etapa = "contador_no_leidos";
              try {
                await syncWhatsappWebChatUnreadCount(current, client, chat);
              } catch (error) {
                console.warn("[whatsapp-web] historial importado; no se pudo actualizar el contador de no leídos", {
                  accountId, tipo: error instanceof Error ? error.name : "Error",
                });
              }
              etapa = "checkpoint";
              await appendFile(archivo, JSON.stringify(chat.id._serialized) + "\n", { mode: 0o600 });
              job.chatsProcessed++;
              completado = true;
            } catch (error) {
              if (intento < 2) await new Promise((resolve) => setTimeout(resolve, (intento + 1) * 1500));
              else console.warn("[whatsapp-web] chat pendiente de recuperación", {
                accountId, etapa, tipo: error instanceof Error ? error.name : "Error",
                detalle: detalleErrorHistorial(error, chat.id._serialized),
              });
            }
          }
          if (!completado) job.errors++;
        }
      };
      await Promise.all(Array.from({ length: concurrencia }, worker));
      };
      await procesarCola(pendientes.filter(c => !c.isGroup), 4);
      await procesarCola(pendientes.filter(c => c.isGroup), 2);
      job.state = job.errors ? "failed" : "completed";
      if (job.errors) job.error = "Algunos chats quedaron pendientes. Reintenta para recuperar solo esos chats.";
    } catch {
      job.state = "failed"; job.errors++; job.error = "No se pudo completar la lectura de WhatsApp.";
    } finally { job.finishedAt = new Date().toISOString(); }
  })();
  return syncStatus(job);
}

/** Lee páginas pequeñas para evitar que una conversación grande bloquee CDP. */
async function* paginasHistorialMigracion(client: Client, chatId: string): AsyncGenerator<Message[]> {
  const page = client.pupPage;
  if (!page) throw new Error("La página histórica no está disponible");
  const Constructor = (whatsappWeb as unknown as {
    Message: new (client: Client, data: unknown) => Message;
  }).Message;
  const leer = async (offset: number, anteriores: boolean) => page.evaluate(async ({ chatId, offset, anteriores }) => {
    const web = window as unknown as {
      WWebJS: { getChat(id: string, opciones: { getAsModel: boolean }): Promise<{ msgs: { getModelsArray(): unknown[] } }>; getMessageModel(m: unknown): unknown };
      require(nombre: string): { loadEarlierMsgs(opciones: { chat: unknown }): Promise<unknown[]> };
    };
    const chat = await web.WWebJS.getChat(chatId, { getAsModel: false });
    if (anteriores) {
      const mensajes = await web.require("WAWebChatLoadMessages").loadEarlierMsgs({ chat });
      return { total: 0, mensajes: (mensajes ?? []).map(m => web.WWebJS.getMessageModel(m)) };
    }
    const cargados = chat.msgs.getModelsArray();
    const fin = Math.max(0, cargados.length - offset);
    return { total: cargados.length, mensajes: cargados.slice(Math.max(0, fin - 100), fin).map(m => web.WWebJS.getMessageModel(m)) };
  }, { chatId, offset, anteriores });
  let offset = 0;
  let resultado = await leer(offset, false);
  const total = resultado.total;
  for (;;) {
    if (resultado.mensajes.length) yield resultado.mensajes.map(m => new Constructor(client, m));
    offset += 100;
    if (offset >= total) break;
    resultado = await leer(offset, false);
  }
  const vistos = new Set<string>();
  for (let pagina = 0; pagina < 10_000; pagina++) {
    resultado = await leer(0, true);
    if (!resultado.mensajes.length) return;
    const mensajes = resultado.mensajes.map(m => new Constructor(client, m));
    const nuevos = mensajes.filter(m => !vistos.has(serializedWebMessageId(m)));
    for (const m of mensajes) vistos.add(serializedWebMessageId(m));
    // Algunas versiones de WhatsApp Web repiten la última página al llegar
    // al inicio disponible del chat, en vez de devolver una página vacía.
    // Sin IDs nuevos no hay progreso adicional que importar.
    if (!nuevos.length) return;
    yield nuevos;
  }
  throw new Error("El historial excede el límite de páginas");
}

export function estadoHistorialMigracion(organizationId: string, accountId: string) {
  return syncStatus(globalForWhatsappWeb.__strbxWhatsappWebMigrationJobs?.get(`${organizationId}:${accountId}`));
}

/** Inicia una revisión idempotente del historial reciente de las sesiones listas. */
export function startWhatsappWebSync(
  organizationId: string
): WhatsappWebSyncStatus | null {
  if (!whatsappWebEnabled()) return null;
  const jobs = whatsappWebSyncJobs();
  const existing = jobs.get(organizationId);
  if (existing?.state === "running") return syncStatus(existing);

  const accounts = [...runtimes().values()].filter(
    (current) =>
      current.organizationId === organizationId &&
      current.state === "ready" &&
      !isWhatsappWebManualOnly(current.accountId, current.phone) &&
      current.client !== null
  );
  if (accounts.length === 0) return null;

  const job: WhatsappWebSyncJob = {
    organizationId,
    state: "running",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    accounts: accounts.length,
    chatsFound: 0,
    chatsProcessed: 0,
    messagesChecked: 0,
    errors: 0,
    error: null,
  };
  jobs.set(organizationId, job);
  void runWhatsappWebSync(job, accounts).catch((error: unknown) => {
    job.state = "failed";
    job.error = errorMessage(error);
    job.finishedAt = new Date().toISOString();
  });
  return syncStatus(job);
}

/** Reads the current WhatsApp Web state for one CRM conversation. */
export async function whatsappWebChatState(input: {
  organizationId: string;
  accountId: string;
  identity: string;
  phone: string | null;
  isGroup: boolean;
}): Promise<WhatsappWebChatState> {
  const current = runtimes().get(input.accountId);
  if (
    !current ||
    current.organizationId !== input.organizationId ||
    current.state !== "ready" ||
    !current.client
  ) {
    return { available: false, reason: "La sesión de WhatsApp Web no está conectada" };
  }

  try {
    const client = current.client;
    const chatId = await resolveWebChatId(
      current,
      client,
      whatsappWebRecipient(input.identity, input.phone, input.isGroup)
    );
    const chat = await client.getChatById(chatId);
    const contact = input.isGroup ? null : await chat.getContact().catch(() => null);
    return {
      available: true,
      archived: chat.archived,
      muted: chat.isMuted,
      pinned: chat.pinned,
      blocked: contact?.isBlocked ?? false,
      savedContact: contact?.isMyContact ?? false,
    };
  } catch (error) {
    return { available: false, reason: errorMessage(error) };
  }
}

/** Executes one explicit chat action against the correct linked account. */
export async function performWhatsappWebChatAction(input: {
  organizationId: string;
  accountId: string;
  conversationId?: string;
  unreadCount?: number;
  identity: string;
  phone: string | null;
  name: string;
  isGroup: boolean;
  action: WhatsappWebChatAction;
}): Promise<WhatsappWebChatState> {
  // `input.phone` es el número del cliente, no el de la línea de WhatsApp.
  // Resolver el teléfono configurado por ID evita caer al runtime Chromium retirado.
  const configuredRustPhone = lineasWhatsappRust()[input.accountId]?.phone ?? null;
  if (
    input.action === "markRead" &&
    whatsappRustAccountConfigured(input.accountId, configuredRustPhone)
  ) {
    const waMessageIds = input.conversationId
      ? await getLatestInboundWhatsappMessageIds(input.organizationId, input.conversationId, Math.max(1, input.unreadCount ?? 1))
      : [];
    const messages = waMessageIds.flatMap((waMessageId) => {
      const ref = claveMensajeWhatsappRust(waMessageId);
      if (!ref || ref.accountId !== input.accountId || ref.fromMe) return [];
      return [{
        // El servicio Rust normaliza @c.us; conservarlo evita confundir una
        // identidad de WhatsApp con un número sin sufijo.
        remoteJid: ref.jid,
        id: ref.id,
        participant: ref.participant,
      }];
    });
    await markWhatsappRustChatRead({
      accountId: input.accountId,
      remoteJid: messages[0]?.remoteJid ?? whatsappWebRecipient(input.identity, input.phone, input.isGroup),
      messages,
    });
    return { available: true };
  }

  const current = runtimes().get(input.accountId);
  if (
    !current ||
    current.organizationId !== input.organizationId ||
    current.state !== "ready" ||
    !current.client
  ) {
    throw new Error("La sesión de WhatsApp Web no está conectada");
  }

  const client = current.client;
  // El ID del grupo ya se obtuvo de una conversación asociada a esta cuenta;
  // para marcar vistos no hace falta volver a descargar toda la lista de chats.
  const chatId = input.action === "markRead" && input.isGroup
    ? input.identity
    : await resolveWebChatId(
        current,
        client,
        whatsappWebRecipient(input.identity, input.phone, input.isGroup)
      );
  const chat = await client.getChatById(chatId);
  const contact = input.isGroup ? null : await chat.getContact().catch(() => null);
  const result: WhatsappWebChatState = {
    available: true,
    archived: chat.archived,
    muted: chat.isMuted,
    pinned: chat.pinned,
    blocked: contact?.isBlocked ?? false,
    savedContact: contact?.isMyContact ?? false,
  };

  switch (input.action) {
    case "toggleArchive": {
      result.archived = !chat.archived;
      if (result.archived) await chat.archive();
      else await chat.unarchive();
      break;
    }
    case "mute8Hours":
      await chat.mute(new Date(Date.now() + 8 * 60 * 60 * 1000));
      result.muted = true;
      break;
    case "muteOneWeek":
      await chat.mute(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
      result.muted = true;
      break;
    case "muteForever":
      await chat.mute();
      result.muted = true;
      break;
    case "unmute":
      await chat.unmute();
      result.muted = false;
      break;
    case "togglePin":
      if (chat.pinned) {
        await chat.unpin();
        result.pinned = false;
      } else if (!(await chat.pin())) {
        throw new Error("WhatsApp no permitió fijar el chat; puede que ya tengas el máximo de chats fijados");
      } else {
        result.pinned = true;
      }
      break;
    case "markRead":
      await chat.sendSeen();
      break;
    case "markUnread":
      await chat.markUnread();
      break;
    case "toggleBlock":
      if (!contact) throw new Error("No se puede bloquear un grupo");
      result.blocked = !contact.isBlocked;
      await setWhatsappWebContactBlocked(
        client,
        chatId,
        result.blocked
      );
      break;
    case "addContact": {
      if (!contact || input.isGroup) throw new Error("Solo se pueden guardar contactos individuales");
      const phone = contact.number.replace(/\D/gu, "");
      if (!phone) throw new Error("Este chat no tiene un teléfono que se pueda guardar");
      const parts = input.name.trim().split(/\s+/u).filter(Boolean);
      await client.saveOrEditAddressbookContact(
        phone,
        parts[0] ?? "Contacto",
        parts.slice(1).join(" ")
      );
      result.savedContact = true;
      break;
    }
    case "clear":
      if (!(await chat.clearMessages())) throw new Error("WhatsApp no confirmó que se limpiara el chat");
      break;
    case "delete":
      if (!(await chat.delete())) throw new Error("WhatsApp no confirmó que se eliminara el chat");
      return { available: true };
  }

  return result;
}

function whatsappWebRecipient(
  identity: string,
  phone: string | null,
  isGroup: boolean
): string {
  if (isGroup || identity.endsWith("@lid")) return identity;
  return phone ?? identity;
}

/** Recupera todas las sesiones habilitadas al abrir una sección autenticada. */
export async function resumeConfiguredWhatsappWebAccounts(organizationId: string) {
  if (!whatsappWebEnabled()) return;
  const accounts = await listWhatsappWebAccounts(organizationId);
  await Promise.all(accounts.filter((account) => account.connector !== "rust" && account.autoConnect && !isWhatsappWebAccountSuspended(account.id, account.phone) && !isWhatsappWebManualOnly(account.id, account.phone)).map(async (account) => {
    const state = whatsappWebSnapshot(account.id);
    if (state.state !== "disconnected" || state.error) return;
    try {
      await startWhatsappWeb(organizationId, account.id);
    } catch (error) {
      console.error(
        `[whatsapp-web] no se pudo reanudar ${account.label}:`,
        error instanceof Error ? error.message : error
      );
    }
  }));
}

/** Inicia una sesión LocalAuth independiente y conserva sus datos en disco. */
export async function startWhatsappWeb(
  organizationId: string,
  accountId: string,
  options: { soloHistorial?: boolean } = {}
) {
  if (!whatsappWebEnabled()) {
    throw new Error("El transporte WhatsApp Web está desactivado");
  }
  if (isWhatsappWebAccountSuspended(accountId)) throw new Error(whatsappSuspensionMessage());

  if (!/^[-_a-z0-9]+$/i.test(accountId)) {
    throw new Error("El identificador de la cuenta WhatsApp no es válido");
  }
  const account = await getWhatsappWebAccount(organizationId, accountId);
  if (!account) throw new Error("La cuenta WhatsApp no pertenece a esta organización");
  const soloHistorial = options.soloHistorial === true && getEnv().WHATSAPP_RUST_PREPARE === "on"
    && Boolean(lineasWhatsappRust()[accountId])
    && account.phone?.replace(/\D/g, "") === lineasWhatsappRust()[accountId]?.phone;
  if (account.connector === "rust" && !soloHistorial) throw new Error("Esta cuenta usa el conector sin Chromium");
  if (isWhatsappWebAccountSuspended(accountId, account.phone)) throw new Error(whatsappSuspensionMessage());
  const manualOnly = isWhatsappWebManualOnly(accountId, account.phone);
  const current = runtime(accountId);
  current.soloHistorial = soloHistorial;
  if (current.organizationId && current.organizationId !== organizationId) {
    throw new Error("Esta cuenta WhatsApp pertenece a otra organización");
  }
  if (current.client && ["starting", "qr", "ready"].includes(current.state)) {
    return whatsappWebSnapshot(accountId);
  }
  if (current.reconnectTimer) clearTimeout(current.reconnectTimer);
  current.reconnectTimer = null;
  if (current.healthCheckTimer) clearInterval(current.healthCheckTimer);
  current.healthCheckTimer = null;
  if (current.startupTimer) clearTimeout(current.startupTimer);
  current.startupTimer = null;

  // Tras un auth_failure puede quedar un navegador viejo en memoria. Ciérralo
  // antes de crear la siguiente sesión para que el operador pueda regenerar
  // el QR sin conflictos de LocalAuth ni procesos Chromium huérfanos.
  if (current.client) {
    const previousClient = current.client;
    current.client = null;
    await previousClient.destroy().catch(() => {});
  }

  const env = getEnv();
  const whatsappDataPath = path.resolve(env.WHATSAPP_WEB_DATA_PATH);
  current.organizationId = organizationId;
  current.autoStart = true;
  current.state = "starting";
  current.qrDataUrl = null;
  current.error = null;
  current.readySetupClient = null;
  current.initialSyncClient = null;

  const executablePath = env.PUPPETEER_EXECUTABLE_PATH;
  const client = new Client({
    // Las líneas manuales usan WhatsApp Web actual sin caché; esa carga puede
    // tardar más que el valor por defecto de 30 s antes de exponer Debug.VERSION.
    authTimeoutMs: manualOnly ? 120_000 : undefined,
    // `userAgent: false` deja visible `HeadlessChrome` y WhatsApp Web bloquea la
    // carga antes del QR. Omitirlo conserva el User-Agent Chrome de escritorio
    // predeterminado de whatsapp-web.js, también para las líneas manuales.
    authStrategy: new LocalAuth({
      clientId: accountId,
      dataPath: whatsappDataPath,
    }),
    // El contenedor ejecuta Next como usuario no root. El caché por defecto
    // de whatsapp-web.js apunta a ./\.wwebjs_cache dentro de /app, que no es
    // escribible; guardarlo junto a LocalAuth además lo conserva entre deploys.
    webVersionCache: manualOnly ? { type: "none" } : {
      type: "local",
      // La cuenta principal conserva el caché anterior; los nuevos números
      // tienen un directorio propio para no escribirlo simultáneamente.
      path: accountId === LEGACY_ACCOUNT_ID
        ? path.join(whatsappDataPath, "web-cache")
        : path.join(whatsappDataPath, "web-cache", accountId),
    },
    puppeteer: {
      protocol: "cdp",
      protocolTimeout: soloHistorial ? 180_000 : 60_000,
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
      ],
    },
    // Un conflicto requiere revisión: nunca expulsar otra sesión automáticamente.
    takeoverOnConflict: false,
    deviceName: "Strbx CRM",
    browserName: "Chrome",
    // Un QR vencido requiere intervención; nunca renovar códigos sin límite.
    qrMaxRetries: 3,
  });
  current.client = client;
  const startupTimeoutMs = manualOnly ? 150_000 : 60_000;
  current.startupTimer = setTimeout(() => {
    if (current.client === client && current.state === "starting") {
      scheduleWhatsappReconnect(current, client, `WhatsApp Web no terminó de iniciar en ${startupTimeoutMs / 1000} segundos`);
    }
  }, startupTimeoutMs);

  client.on("qr", (qr) => {
    if (current.client !== client) return;
    console.info("[whatsapp-web] QR recibido");
    void QRCode.toDataURL(qr, { margin: 2, width: 320 })
      .then((dataUrl) => {
        if (current.client !== client) return;
        if (current.startupTimer) clearTimeout(current.startupTimer);
        current.startupTimer = null;
        current.qrDataUrl = dataUrl;
        current.state = "qr";
      })
      .catch((error: unknown) => {
        if (current.client !== client) return;
        current.error = errorMessage(error);
        current.state = "disconnected";
      });
  });
  client.on("authenticated", () => {
    if (current.client !== client) return;
    console.info("[whatsapp-web] sesión autenticada", { accountId });
    current.qrDataUrl = null;
    current.error = null;
  });
  client.on("change_state", (state) => {
    if (current.client !== client) return;
    console.info("[whatsapp-web] estado de WhatsApp", { accountId, state: String(state) });
    // Cerrar la salida en el mismo evento, sin esperar al chequeo de 30 s.
    // UNPAIRED es normal antes del QR; después de estar listo sí exige revisión.
    const initialPairing = ["starting", "qr"].includes(current.state)
      && ["UNPAIRED", "UNPAIRED_IDLE"].includes(String(state));
    if (!initialPairing && requiresWhatsappSessionReview(state)) stopWhatsappSession(current, client, String(state));
  });
  client.on("ready", () => {
    if (current.client !== client) return;
    current.phone = client.info?.wid?.user ?? null;
    if (current.soloHistorial && current.phone !== lineasWhatsappRust()[accountId]?.phone) {
      stopWhatsappSession(current, client, "El perfil histórico pertenece a otra línea");
      return;
    }
    if (isWhatsappWebAccountSuspended(accountId, current.phone)) {
      void saveWhatsappWebAccountIdentity(accountId, current.phone).catch(() => {});
      stopWhatsappSession(current, client, WHATSAPP_SUSPENSION_MESSAGE);
      return;
    }
    if (current.readySetupClient === client) return;
    current.readySetupClient = client;
    void installWebCompatibility(client).then(() => {
      if (current.client !== client) return;
      console.info("[whatsapp-web] sesión lista, compatibilidad de IDs instalada", { accountId });
      current.qrDataUrl = null;
      current.error = null;
      current.phone = client.info?.wid?.user ?? null;
      current.name = client.info?.pushname ?? null;
      return saveWhatsappWebAccountIdentity(accountId, current.phone).catch((error: unknown) => {
        console.warn("[whatsapp-web] no se guardó el número de la sesión:", error);
      }).then(() => {
        if (current.client !== client) return;
        current.state = "ready";
        if (current.startupTimer) clearTimeout(current.startupTimer);
        current.startupTimer = null;
        current.reconnectAttempts = 0;
        startWhatsappHealthCheck(current, client);
        if (!current.soloHistorial && !isWhatsappWebManualOnly(accountId, current.phone)) {
          void import("@/server/whatsapp/stickers")
            .then(({ retryWhatsappStickers }) => retryWhatsappStickers(organizationId, accountId))
            .catch(() => console.warn("[whatsapp-web] no se pudieron recuperar los stickers pendientes"));
          queueInitialWhatsappSync(current, client, accountId);
        }
      });
    }).catch((error: unknown) => {
      if (current.client !== client) return;
      if (current.startupTimer) clearTimeout(current.startupTimer);
      current.startupTimer = null;
      current.state = "auth_failure";
      current.error = "No se pudo preparar la compatibilidad de WhatsApp Web";
      console.error("[whatsapp-web] fallo preparando IDs de mensajes:", error);
    });
  });
  client.on("auth_failure", () => {
    if (current.client !== client) return;
    console.error("[whatsapp-web] fallo de autenticación", { accountId });
    stopWhatsappSession(current, client, "AUTH_FAILURE");
  });
  client.on("disconnected", (reason) => {
    if (current.client !== client) return;
    const detail = String(reason || "WhatsApp Web desconectó la sesión");
    console.warn("[whatsapp-web] sesión desconectada", { accountId, reason: detail });
    if (requiresWhatsappSessionReview(detail)) {
      stopWhatsappSession(current, client, detail);
      return;
    }
    scheduleWhatsappReconnect(current, client, detail);
  });
  client.on("message", (message) => {
    if (current.client !== client) return;
    const receivedAt = Date.now();
    const waTimestamp = Number(message.timestamp) * 1000;
    const waAgeMs = receivedAt - waTimestamp;
    if (waAgeMs >= 5_000 && waAgeMs < 120_000) {
      console.warn(
        `[whatsapp-web] el evento llegó ${Math.round(waAgeMs / 1000)}s después de la hora del mensaje en WhatsApp (tipo=${message.type})`
      );
    }
    void ingestWebMessage(current, message, receivedAt).catch((error: unknown) => {
      console.error("[whatsapp-web] no se pudo ingresar el mensaje:", error);
    });
  });
  client.on("message_edit", (message, newBody) => {
    if (current.client !== client || message.isStatus || !current.organizationId) return;
    const waMessageId = `web:${current.accountId}:${serializedWebMessageId(message)}`;
    // La ruta del CRM persistirá su edición al confirmar el mismo cambio.
    if (current.crmEditIds.has(waMessageId)) return;
    void ingestWhatsappWebMessageEdit({
      organizationId: current.organizationId,
      waMessageId,
      text: String(newBody),
    }).catch((error: unknown) => {
      console.error("[whatsapp-web] no se pudo sincronizar una edición:", error);
    });
  });
  client.on("message_revoke_everyone", (message, revokedMessage) => {
    if (current.client !== client || !current.organizationId || message.isStatus) return;
    const targetKey = revokedMessage?.id ?? message.protocolMessageKey;
    if (!targetKey) return;
    const originalId = revokedMessage
      ? serializedWebMessageId(revokedMessage)
      : whatsappWebMessageId(targetKey);
    void ingestWhatsappWebMessageRevocation({
      organizationId: current.organizationId,
      waMessageId: `web:${current.accountId}:${originalId}`,
      placeholder: (revokedMessage?.fromMe ?? message.protocolMessageKey?.fromMe)
        ? "Eliminaste este mensaje."
        : "Este mensaje fue eliminado para todos.",
    }).catch((error: unknown) => {
      console.error("[whatsapp-web] no se pudo sincronizar la eliminación:", error);
    });
  });
  client.on("unread_count", (chat) => {
    if (current.client !== client || current.state !== "ready") return;
    void syncWhatsappWebChatUnreadCount(current, client, chat).catch((error: unknown) => {
      console.warn(
        `[whatsapp-web] no se pudo sincronizar el estado leído de ${chat.id._serialized}:`,
        error instanceof Error ? error.message : error
      );
    });
  });
  client.on("message_create", (message) => {
    if (current.client !== client) return;
    if (!message.fromMe || message.isStatus) return;
    const waMessageId = serializedWebMessageId(message);
    // El evento se emite antes de que termine sendMessage, especialmente con
    // adjuntos. Espera esa operación para no etiquetar un envío del CRM como
    // respuesta del celular ni duplicarlo en la base.
    const pendingSends = [...current.pendingSends];
    void reconcileWhatsappEcho(pendingSends,
      () => current.client === client && !current.crmOutboundIds.has(waMessageId),
      () => ingestWebManualMessage(current, message)
    ).catch((error: unknown) => {
        console.error(
          "[whatsapp-web] no se pudo ingresar el mensaje manual:",
          error
        );
    });
  });
  client.on("message_ack", (message, ack) => {
    if (current.client !== client || !message.fromMe || message.isStatus || !current.organizationId) return;
    const status = ack < 0
      ? "failed"
      : ack >= 3
        ? "read"
        : ack >= 2
          ? "delivered"
          : ack >= 1
            ? "sent"
            : "pending";
    if (status === "pending") return;

    const update = {
      id: `web:${current.accountId}:${serializedWebMessageId(message)}`,
      status,
      timestamp: String(Math.floor(Date.now() / 1000)),
    };
    const organizationId = current.organizationId;
    const apply = async (attempt = 0): Promise<void> => {
      const found = await applyStatusUpdate(organizationId, update);
      // The ACK can beat the HTTP handler's DB insert by a few milliseconds.
      // Retry briefly so the CRM still records the real status without delaying send.
      if (!found && attempt < 8) {
        setTimeout(() => {
          void apply(attempt + 1).catch((error: unknown) => {
            console.warn("[whatsapp-web] no se pudo guardar el acuse del mensaje:", error);
          });
        }, 100);
      }
    };
    void apply().catch((error: unknown) => {
      console.warn("[whatsapp-web] no se pudo guardar el acuse del mensaje:", error);
    });
  });

  void client
    .initialize()
    .then(() => recoverReadyState(client, current))
    .catch((error: unknown) => {
      if (current.client !== client) return;
      console.error("[whatsapp-web] no se pudo iniciar Chromium:", error);
      scheduleWhatsappReconnect(current, client, errorMessage(error));
    });

  return whatsappWebSnapshot(accountId);
}

/**
 * whatsapp-web.js puede perder el evento `change:hasSynced` si una sesión
 * LocalAuth se restaura muy rápido. En ese caso WhatsApp Web queda conectado,
 * pero la librería nunca emite `ready` ni instala sus listeners. Reintentamos
 * su callback interno solo cuando el socket ya está CONNECTED.
 */
async function recoverReadyState(client: Client, current: Runtime): Promise<void> {
  if (current.client !== client || (current.state as WhatsappWebState) === "ready") return;

  const state = await client.getState().catch(() => null);
  if (state !== "CONNECTED") return;

  const page = (client as Client & {
    pupPage?: { evaluate<T>(expression: string): Promise<T> };
  }).pupPage;
  if (!page) return;

  await page.evaluate(`(async () => {
    if (typeof window.WWebJS === "undefined" && typeof window.onAppStateHasSyncedEvent === "function") {
      await window.onAppStateHasSyncedEvent();
      return "recovered";
    }
    return "already-ready";
  })()`);

  if (current.client !== client) return;
  if ((current.state as WhatsappWebState) === "ready") return;
  if (current.readySetupClient === client) return;
  current.error = "WhatsApp Web está conectado, pero no terminó de inicializarse. Recarga para reintentar.";
  console.warn("[whatsapp-web] socket CONNECTED pero no se recibió el evento ready");
  scheduleWhatsappReconnect(current, client, current.error);
}

export async function stopWhatsappWeb(
  accountId: string,
  removeSession = true
): Promise<void> {
  const current = runtime(accountId);
  const client = current.client;
  clearWhatsappRuntimeTimers(current);
  current.client = null;
  current.qrDataUrl = null;
  current.state = "disconnected";
  current.phone = null;
  current.name = null;
  current.error = null;
  current.organizationId = null;
  current.autoStart = false;
  current.crmOutboundIds.clear();
  current.crmEditIds.clear();
  current.pendingSends.clear();
  current.webChatIdsByPhone.clear();
  current.readySetupClient = null;
  current.initialSyncClient = null;
  current.reconnectAttempts = 0;
  if (!client) return;

  try {
    if (removeSession) await client.logout();
  } catch (error) {
    console.warn("[whatsapp-web] no se pudo cerrar la sesión:", error);
  } finally {
    await client.destroy().catch(() => {});
  }
}

export async function sendWhatsappWebText(
  accountId: string,
  recipient: string,
  text: string
): Promise<string> {
  const current = runtime(accountId);
  const client = readyClient(accountId);
  const chatId = await resolveWebChatId(current, client, recipient);
  return sendWebMessage(current, client, chatId, text, {
    // Espera el resultado remoto para no dejar mensajes pendientes cuando
    // WhatsApp rechaza el envío (por ejemplo, por una sesión/LID inválidos).
    waitUntilMsgSent: true,
  });
}

/** Extrae el ID de WhatsApp de un mensaje persistido por cualquier sesión QR. */
export function parseWhatsappWebMessageId(waMessageId: string): string | null {
  const match = /^web:[^:]+:(.+)$/.exec(waMessageId);
  return match?.[1] || null;
}

/** Envía una respuesta citando un mensaje del mismo chat tras una revinculación QR. */
export async function sendWhatsappWebReply(input: {
  organizationId: string;
  accountId: string;
  recipient: string;
  waMessageId: string;
  text: string;
}): Promise<string> {
  const current = runtime(input.accountId);
  if (current.organizationId !== input.organizationId) {
    throw new Error("La sesión de WhatsApp no pertenece a esta organización");
  }
  const client = readyClient(input.accountId);
  const serializedId = parseWhatsappWebMessageId(input.waMessageId);
  if (!serializedId) throw new Error("Este mensaje no tiene un identificador de WhatsApp Web válido");
  const quoted = await whatsappWebMessageBySerializedId(client, serializedId);
  const targetChatId = await resolveWebChatId(current, client, input.recipient);
  const quotedChat = await quoted.getChat();
  if (quotedChat.id._serialized !== targetChatId) {
    throw new Error("El mensaje citado no pertenece a esta conversación");
  }

  const operation = (async () => {
    const sent = await quoted.reply(input.text, targetChatId, {
      waitUntilMsgSent: true,
    });
    const serializedId = sentWebMessageId(sent);
    rememberCrmOutboundId(current, serializedId);
    return `web:${current.accountId}:${serializedId}`;
  })();
  current.pendingSends.add(operation);
  try {
    return await operation;
  } finally {
    current.pendingSends.delete(operation);
  }
}

/** Edita texto saliente propio; WhatsApp decide si el plazo sigue abierto. */
export async function editWhatsappWebMessage(input: {
  organizationId: string;
  accountId: string;
  waMessageId: string;
  text: string;
}): Promise<void> {
  const current = runtime(input.accountId);
  if (current.organizationId !== input.organizationId) {
    throw new Error("La sesión de WhatsApp no pertenece a esta organización");
  }
  const message = await whatsappWebMessageForReaction(input);
  if (!message.fromMe || message.type !== "chat") {
    throw new Error("Solo se pueden editar mensajes de texto enviados por este negocio");
  }
  const editable = message as Message & {
    edit?: (content: string) => Promise<Message | null>;
  };
  if (typeof editable.edit !== "function") {
    throw new Error("La sesión de WhatsApp no tiene disponible la edición de mensajes");
  }

  current.crmEditIds.add(input.waMessageId);
  try {
    const edited = await editable.edit(input.text);
    if (!edited) {
      throw new Error("WhatsApp no permitió editar el mensaje; revisa si venció el plazo");
    }
  } finally {
    current.crmEditIds.delete(input.waMessageId);
  }
}

/** Revoca un mensaje propio para todos; nunca cae en "eliminar solo para mí". */
export async function deleteWhatsappWebMessageForEveryone(input: {
  organizationId: string;
  accountId: string;
  waMessageId: string;
}): Promise<void> {
  const message = await whatsappWebMessageForReaction(input);
  const sentAt = Number(message.timestamp) * 1000;
  const age = Date.now() - sentAt;
  if (!Number.isFinite(sentAt) || age < 0 || age > WHATSAPP_MESSAGE_DELETE_WINDOW_MS) {
    throw new Error("WhatsApp solo permite eliminar para todos dentro de las primeras 48 horas");
  }

  const client = readyClient(input.accountId);
  const page = (client as Client & {
    pupPage?: { evaluate<T>(expression: string): Promise<T> };
  }).pupPage;
  if (!page) throw new Error("La sesión de WhatsApp Web no está lista para eliminar mensajes");

  // Message.delete(true) cae silenciosamente en eliminación local cuando
  // WhatsApp no permite revocar. Comprobamos la misma capacidad antes de
  // llamarlo para garantizar que no desaparezca solo de nuestro dispositivo.
  const serializedId = serializedWebMessageId(message);
  const canRevoke = await page.evaluate<boolean>(`(async () => {
    const id = ${JSON.stringify(serializedId)};
    const messages = window.require('WAWebCollections').Msg;
    const target = messages.get(id) || (await messages.getMessagesById([id]))?.messages?.[0];
    if (!target) return false;
    const capability = window.require('WAWebMsgActionCapability');
    return Boolean(capability.canSenderRevokeMsg(target) || capability.canAdminRevokeMsg(target));
  })()`);
  if (!canRevoke) {
    if (!message.fromMe && !message.id.remote.endsWith("@g.us")) {
      throw new Error("En un chat individual solo puedes eliminar para todos los mensajes que enviaste desde esta línea.");
    }
    if (!message.fromMe) {
      throw new Error("WhatsApp solo permite eliminar mensajes de otras personas si esta línea es administradora del grupo.");
    }
    throw new Error("WhatsApp no autorizó eliminar este mensaje para todos. El mensaje sigue intacto en el chat.");
  }

  const deleteForEveryone = message.delete as unknown as (
    everyone?: boolean,
    clearMedia?: boolean
  ) => Promise<boolean | void>;
  const deleted = await deleteForEveryone.call(message, true, true);
  if (deleted === false) throw new Error("WhatsApp no confirmó la eliminación para todos");
}

export async function sendWhatsappWebMedia(input: {
  accountId: string;
  recipient: string;
  data: Buffer | Uint8Array;
  mimeType: string;
  fileName?: string;
  caption?: string;
  sendAsSticker?: boolean;
  quotedMessageId?: string;
}): Promise<string> {
  const current = runtime(input.accountId);
  const client = readyClient(input.accountId);
  const media = new MessageMedia(
    input.mimeType,
    Buffer.from(input.data).toString("base64"),
    input.fileName ?? undefined,
    input.data.byteLength
  );
  const chatId = await resolveWebChatId(current, client, input.recipient);
  let quotedMessageId: string | null = null;
  if (input.quotedMessageId) {
    const serializedId = parseWhatsappWebMessageId(input.quotedMessageId);
    if (!serializedId) throw new Error("Este mensaje no tiene un identificador de WhatsApp Web válido");
    const quoted = await whatsappWebMessageBySerializedId(client, serializedId);
    const quotedChat = await quoted.getChat();
    if (quotedChat.id._serialized !== chatId) {
      throw new Error("El mensaje citado no pertenece a esta conversación");
    }
    quotedMessageId = serializedId;
  }
  return sendWebMessage(current, client, chatId, media, {
    ...(input.sendAsSticker ? { sendMediaAsSticker: true } : { caption: input.caption }),
    ...(quotedMessageId ? { quotedMessageId } : {}),
    // En archivos normales, no bloquear el editor esperando el acuse final:
    // WhatsApp puede tardar varios segundos aunque ya haya encolado el archivo.
    // Los stickers conservan la espera de confirmación actual.
    waitUntilMsgSent: input.sendAsSticker === true,
  });
}

export async function sendWhatsappWebLocation(input: {
  accountId: string;
  recipient: string;
  latitude: number;
  longitude: number;
  name?: string;
  address?: string;
}): Promise<string> {
  const { Location } = await import("whatsapp-web.js");
  const current = runtime(input.accountId);
  const client = readyClient(input.accountId);
  const chatId = await resolveWebChatId(current, client, input.recipient);
  return sendWebMessage(
    current,
    client,
    chatId,
    new Location(input.latitude, input.longitude, {
      name: input.name,
      address: input.address,
    }),
    { waitUntilMsgSent: false }
  );
}

export async function sendWhatsappWebContact(input: {
  accountId: string;
  recipient: string;
  name: string;
  phone: string;
}): Promise<string> {
  const current = runtime(input.accountId);
  const client = readyClient(input.accountId);
  const digits = input.phone.replace(/\D/g, "");
  const safeName = input.name
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/([;,])/g, "\\$1");
  const vCard = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${safeName}`,
    `TEL;type=CELL;type=VOICE;waid=${digits}:${input.phone}`,
    "END:VCARD",
  ].join("\n");
  const chatId = await resolveWebChatId(current, client, input.recipient);
  return sendWebMessage(current, client, chatId, vCard, {
    parseVCards: true,
    waitUntilMsgSent: false,
  });
}

/** Publica un estado desde una sesión Chromium conectada. WhatsApp aplica la
 * audiencia que el propietario configuró para esa línea en su teléfono. */
export async function publishWhatsappWebStatus(input: {
  organizationId: string;
  accountId: string;
  kind: "text" | "image" | "video";
  text?: string;
  backgroundArgb?: number;
  mimeType?: string;
  caption?: string;
  dataBase64?: string;
}): Promise<string> {
  const current = runtime(input.accountId);
  if (current.organizationId !== input.organizationId) {
    throw new Error("La sesión de WhatsApp no pertenece a esta organización");
  }
  const account = await getWhatsappWebAccount(input.organizationId, input.accountId);
  if (!account || account.connector !== "web") {
    throw new Error("Esta línea no usa una sesión WhatsApp Web compatible");
  }
  const client = readyClient(input.accountId);
  if (input.kind === "text") {
    const argb = input.backgroundArgb ?? 0xff174b85;
    const backgroundColor = `#${(argb & 0x00ff_ffff).toString(16).padStart(6, "0")}`;
    return sendWebMessage(current, client, "status@broadcast", input.text ?? "", {
      sendSeen: false,
      waitUntilMsgSent: true,
      extra: { backgroundColor, fontStyle: 0 },
    });
  }

  const mimeType = input.mimeType ?? "";
  const allowedMimeTypes = input.kind === "image"
    ? new Set(["image/jpeg"])
    : new Set(["video/mp4", "video/3gpp"]);
  const encoded = input.dataBase64 ?? "";
  if (!allowedMimeTypes.has(mimeType) || !encoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new Error("El archivo del estado no tiene un formato válido");
  }
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.length === 0 || bytes.length > 16 * 1024 * 1024) {
    throw new Error("El archivo del estado debe pesar hasta 16 MB");
  }
  const extension = input.kind === "image" ? "jpg" : mimeType === "video/3gpp" ? "3gp" : "mp4";
  const media = new MessageMedia(mimeType, encoded, `estado.${extension}`, bytes.length);
  return sendWebMessage(current, client, "status@broadcast", media, {
    caption: input.caption?.trim() || undefined,
    sendSeen: false,
    waitUntilMsgSent: true,
  });
}

type WebSendContent = Parameters<Client["sendMessage"]>[1];
type WebSendOptions = Parameters<Client["sendMessage"]>[2];

/**
 * Una llamada de envío por acción. Un retorno vacío puede aparecer DESPUÉS
 * de enviar: nunca se reenvía a ciegas, porque duplicaría el mensaje real.
 */
async function sendWebMessage(
  current: Runtime,
  client: Client,
  chatId: string,
  content: WebSendContent,
  options: WebSendOptions
): Promise<string> {
  const operation = (async () => {
    if (isWhatsappWebAccountSuspended(current.accountId, current.phone)) throw new Error(WHATSAPP_SUSPENSION_MESSAGE);
    await installWebCompatibility(client);
    if (current.client !== client || current.state !== "ready") throw new Error("La sesión de WhatsApp dejó de estar disponible antes de enviar");
    if (isWhatsappWebAccountSuspended(current.accountId, current.phone)) throw new Error(WHATSAPP_SUSPENSION_MESSAGE);
    const sent = await client.sendMessage(chatId, content, options);
    const messageId = sentWebMessageId(sent);
    rememberCrmOutboundId(current, messageId);
    // Ingesta y envío comparten exactamente la misma llave de idempotencia.
    return `web:${current.accountId}:${messageId}`;
  })();
  current.pendingSends.add(operation);
  try {
    return await operation;
  } finally {
    current.pendingSends.delete(operation);
  }
}

async function installWebCompatibility(client: Client): Promise<void> {
  if (!client.pupPage) throw new Error("El navegador de WhatsApp no está disponible");
  await client.pupPage.evaluate(installWhatsappWebCompatibility);
}

/** Descarga diferida y on-demand, limitada a la organización de esta sesión. */
export async function downloadWhatsappWebFile(
  organizationId: string,
  accountId: string,
  messageId: string,
  attempts = 3
) {
  const current = runtime(accountId);
  if (current.organizationId !== organizationId) {
    throw new Error("La sesión de WhatsApp no pertenece a esta organización");
  }
  const client = readyClient(accountId);
  await installWebCompatibility(client);
  return downloadWebFileWithRetries(() => client.getMessageById(messageId), attempts);
}

export type WhatsappWebMessageReaction = {
  emoji: string;
  count: number;
  hasReactionByMe: boolean;
};

/** Lee las reacciones desde WhatsApp Web sin exponer IDs de remitentes. */
export async function getWhatsappWebMessageReactions(input: {
  organizationId: string;
  accountId: string;
  waMessageId: string;
}): Promise<WhatsappWebMessageReaction[]> {
  const reactions = await getWhatsappWebMessageReactionsBatch({
    ...input,
    waMessageIds: [input.waMessageId],
  });
  return reactions[input.waMessageId] ?? [];
}

/** Consulta en una sola evaluación los agregados de los mensajes visibles. */
export async function getWhatsappWebMessageReactionsBatch(input: {
  organizationId: string;
  accountId: string;
  waMessageIds: string[];
}): Promise<Record<string, WhatsappWebMessageReaction[]>> {
  const current = runtime(input.accountId);
  if (current.organizationId !== input.organizationId) {
    throw new Error("La sesión de WhatsApp no pertenece a esta organización");
  }
  const prefix = `web:${input.accountId}:`;
  const serializedIds = input.waMessageIds.map((id) => {
    if (!id.startsWith(prefix)) {
      throw new Error("Este mensaje no tiene un identificador de WhatsApp Web válido");
    }
    const serializedId = id.slice(prefix.length);
    if (!serializedId) throw new Error("El mensaje ya no está disponible en WhatsApp Web");
    return serializedId;
  });
  if (serializedIds.length === 0) return {};

  const client = readyClient(input.accountId);
  await installWebCompatibility(client);
  const pupPage = client.pupPage;
  if (!pupPage) throw new Error("El navegador de WhatsApp no está disponible");
  const entries = await pupPage.evaluate(async (messageIds: string[]) => {
    const collection = window.require("WAWebCollections").Reactions;
    return Promise.all(messageIds.map(async (id) => {
      const aggregate = await collection.find(id);
      return { id, reactions: aggregate?.reactions?.serialize?.() ?? [] };
    }));
  }, serializedIds);

  const result: Record<string, WhatsappWebMessageReaction[]> = {};
  for (const entry of entries) {
    result[`web:${input.accountId}:${entry.id}`] = normalizeWhatsappMessageReactions(entry.reactions);
  }
  return result;
}

/** Envía, cambia o quita la reacción propia (emoji vacío) en WhatsApp Web. */
export async function reactToWhatsappWebMessage(input: {
  organizationId: string;
  accountId: string;
  waMessageId: string;
  emoji: string;
}): Promise<void> {
  const message = await whatsappWebMessageForReaction(input);
  await message.react(input.emoji);
}

async function whatsappWebMessageForReaction(input: {
  organizationId: string;
  accountId: string;
  waMessageId: string;
}) {
  const current = runtime(input.accountId);
  if (current.organizationId !== input.organizationId) {
    throw new Error("La sesión de WhatsApp no pertenece a esta organización");
  }
  const prefix = `web:${input.accountId}:`;
  if (!input.waMessageId.startsWith(prefix)) {
    throw new Error("Este mensaje no tiene un identificador de WhatsApp Web válido");
  }
  const serializedId = input.waMessageId.slice(prefix.length);
  if (!serializedId) throw new Error("El mensaje ya no está disponible en WhatsApp Web");

  const client = readyClient(input.accountId);
  return whatsappWebMessageBySerializedId(client, serializedId);
}

async function whatsappWebMessageBySerializedId(client: Client, serializedId: string) {
  await installWebCompatibility(client);
  const message = await client.getMessageById(serializedId).catch(() => null);
  if (message) return message;

  // getMessageById solo busca en la colección cargada/sincronizada. El hilo
  // del CRM puede mostrar mensajes que WhatsApp todavía no ha materializado
  // en su colección local; cargar un tramo del chat permite recuperar esos IDs.
  const parts = serializedId.split("_");
  const chatId = parts.length >= 3 && parts.length <= 4 ? parts[1] : undefined;
  if (!chatId || !chatId.includes("@")) {
    throw new Error("WhatsApp Web devolvió un identificador de mensaje inválido");
  }
  const chat = await client.getChatById(chatId).catch(() => undefined);
  if (chat) {
    const messages = await chat.fetchMessages({ limit: 100 });
    const recovered = messages.find((candidate) => serializedWebMessageId(candidate) === serializedId);
    if (recovered) return recovered;
  }
  throw new Error("WhatsApp Web aún no tiene cargado ese mensaje. Abre el chat en WhatsApp Web para sincronizarlo y vuelve a intentar.");
}

function sentWebMessageId(sent: Message | undefined): string {
  if (!sent) {
    throw new Error(
      "WhatsApp no confirmó el envío. Revisa el chat antes de volver a enviarlo."
    );
  }
  return whatsappWebMessageId(sent.id);
}

function rememberCrmOutboundId(current: Runtime, id: string): void {
  current.crmOutboundIds.add(id);
  const timer = setTimeout(() => current.crmOutboundIds.delete(id), 60_000);
  timer.unref?.();
}

function readyClient(accountId: string): Client {
  const current = runtime(accountId);
  if (isWhatsappWebAccountSuspended(accountId, current.phone)) throw new Error(WHATSAPP_SUSPENSION_MESSAGE);
  if (!current.client || current.state !== "ready") {
    throw new Error("WhatsApp Web todavía no está conectado");
  }
  return current.client;
}

async function syncWhatsappWebGroups(
  current: Runtime,
  client: Client,
  knownChats?: Awaited<ReturnType<Client["getChats"]>>
): Promise<void> {
  if (!current.organizationId || current.client !== client) return;
  const chats = knownChats ?? await client.getChats();
  const groups = chats.filter(
    (chat) => chat.isGroup && isWhatsappGroupJid(chat.id._serialized)
  );
  let synced = 0;
  // Lotes pequeños para no saturar MariaDB si la cuenta tiene muchos grupos.
  for (let offset = 0; offset < groups.length; offset += 10) {
    if (current.client !== client) return;
    const batch = groups.slice(offset, offset + 10);
    const results = await Promise.all(
      batch.map((chat) =>
        ensureWhatsappWebGroupConversation({
          organizationId: current.organizationId!,
          whatsappWebAccountId: current.accountId,
          groupId: chat.id._serialized,
          groupName: chat.name,
        }).catch((error: unknown) => {
          console.warn(
            `[whatsapp-web] no se pudo sincronizar el grupo ${chat.id._serialized}:`,
            error instanceof Error ? error.message : error
          );
          return null;
        })
      )
    );
    synced += results.filter(Boolean).length;
  }
  console.info(`[whatsapp-web] ${synced} grupos sincronizados en ${current.accountId}`);
}

async function syncWhatsappWebUnreadCounts(
  current: Runtime,
  client: Client,
  knownChats?: Awaited<ReturnType<Client["getChats"]>>
): Promise<void> {
  if (!current.organizationId || current.client !== client) return;
  const chats = knownChats ?? await client.getChats();
  // Lotes limitados para evitar consultas simultáneas masivas al reconectar.
  for (let offset = 0; offset < chats.length; offset += 10) {
    if (current.client !== client) return;
    await Promise.all(chats.slice(offset, offset + 10).map(async (chat) => {
      try {
        await syncWhatsappWebChatUnreadCount(current, client, chat);
      } catch (error) {
        console.warn(
          `[whatsapp-web] no se pudo sincronizar el contador de ${chat.id._serialized}:`,
          error instanceof Error ? error.message : error
        );
      }
    }));
  }
}

async function runWhatsappWebSync(
  job: WhatsappWebSyncJob,
  accounts: Runtime[]
): Promise<void> {
  for (const current of accounts) {
    const client = current.client;
    if (!client || current.state !== "ready") {
      job.errors += 1;
      continue;
    }

    try {
      const chats = prioritizeWhatsappChats(await client.getChats());
      job.chatsFound += chats.length;
      await syncWhatsappWebGroups(current, client, chats);

      // Lotes pequeños evitan saturar WhatsApp Web, Chromium y MariaDB.
      for (let offset = 0; offset < chats.length; offset += 3) {
        if (current.client !== client || current.state !== "ready") {
          job.errors += 1;
          break;
        }
        const batch = chats.slice(offset, offset + 3);
        await Promise.all(batch.map(async (chat) => {
          try {
            job.messagesChecked += await importWhatsappChatHistory(current, client, chat, 20);
          } catch {
            job.errors += 1;
          } finally {
            job.chatsProcessed += 1;
          }
        }));
      }

      // Los mensajes históricos no incrementan el contador uno a uno; se
      // restaura el valor exacto que reporta WhatsApp al final de la revisión.
      await syncWhatsappWebUnreadCounts(current, client, chats);
    } catch {
      job.errors += 1;
    }
  }

  job.state = job.errors > 0 && job.chatsProcessed === 0 ? "failed" : "completed";
  job.finishedAt = new Date().toISOString();
}

type ContextoChatHistorico = {
  chatId: string;
  nombre: string;
  identidad: { identity: string; phone: string | null; chatId: string } | null;
  nombreContacto: string | null;
};

async function importWhatsappChatHistory(
  current: Runtime, client: Client, chat: Awaited<ReturnType<Client["getChats"]>>[number], limit: number, recovered?: Message[], reintentarAdjuntos = true, compartido?: { valor?: ContextoChatHistorico }
) {
  if (!current.organizationId || current.client !== client) throw new Error("Sesión desconectada");
  const organizationId = current.organizationId;
  const messages = (recovered ?? await chat.fetchMessages({ limit })).filter((message) => !message.isStatus && !isWhatsappSystemNotice(message));
  const known = await knownWhatsappWebMessages(current.organizationId,
    messages.map((message) => `web:${current.accountId}:${serializedWebMessageId(message)}`));
  const existingIds = new Set(known.map((message) => message.waMessageId));
  const emptyIds = new Set(known.filter((message) => message.needsContentRecovery).map((message) => message.waMessageId));
  for (const existing of known) {
    if (reintentarAdjuntos && existing.mediaAssetId && existing.fetchStatus !== "available") {
      void ensureAssetAvailable(current.organizationId, existing.mediaAssetId, true).catch(() => {});
    }
  }
  messages.sort((left, right) => left.timestamp - right.timestamp);
  let contexto: ContextoChatHistorico | undefined = compartido?.valor;
  const procesar = async (message: Message) => {
    if (current.client !== client) throw new Error("Sesión desconectada");
    const waMessageId = `web:${current.accountId}:${serializedWebMessageId(message)}`;
    if (existingIds.has(waMessageId)) {
      if (emptyIds.has(waMessageId)) await restoreEmptyWhatsappWebMessageText({
        organizationId, waMessageId, text: whatsappWebMessageText(message),
      });
      return;
    }
    if (!contexto) {
      const chatId = chat.id._serialized;
      const contacto = chat.isGroup ? null : await client.getContactById(chatId).catch(() => null);
      const identidad = chat.isGroup ? null : await webIdentityFromMessage(client, chatId, contacto);
      contexto = {
        chatId, nombre: chat.name ?? "", identidad,
        nombreContacto: contacto?.pushname || contacto?.name || contacto?.shortName || null,
      };
      if (compartido) compartido.valor = contexto;
    }
    if (message.fromMe) await ingestWebManualMessage(current, message, true, contexto);
    else await ingestWebMessage(current, message, 0, true, contexto);
  };
  if (compartido) {
    // Crear primero el hilo evita carreras al importar mensajes del mismo chat.
    const primero = messages.findIndex(m => !existingIds.has(`web:${current.accountId}:${serializedWebMessageId(m)}`));
    if (primero >= 0) await procesar(messages[primero]!);
    const restantes = messages.filter((_, i) => i !== primero);
    for (let i = 0; i < restantes.length; i += 4) {
      await Promise.all(restantes.slice(i, i + 4).map(procesar));
    }
  } else {
    for (const message of messages) await procesar(message);
  }
  return messages.length;
}

async function syncWhatsappWebChatUnreadCount(
  current: Runtime,
  client: Client,
  chat: Awaited<ReturnType<Client["getChats"]>>[number]
): Promise<void> {
  if (!current.organizationId || current.client !== client) return;
  const chatId = chat.id._serialized;
  const resolved = chat.isGroup
    ? { identity: chatId, phone: null }
    : await webIdentityFromMessage(client, chatId, null);
  if (!resolved || current.client !== client) return;
  await syncWhatsappWebUnreadCount({
    organizationId: current.organizationId,
    whatsappWebAccountId: current.accountId,
    identity: resolved.identity,
    phone: resolved.phone,
    isGroup: chat.isGroup,
    unreadCount: chat.unreadCount,
  });
}

async function resolveWebChatId(
  current: Runtime,
  client: Client,
  recipient: string
): Promise<string> {
  const raw = recipient.trim();
  if (isWhatsappGroupJid(raw)) {
    const chats = await client.getChats().catch(() => []);
    const group = chats.find(
      (chat) => chat.isGroup && chat.id._serialized === raw
    );
    if (!group) {
      throw new Error("No se encontró este grupo en la sesión de WhatsApp vinculada");
    }
    return group.id._serialized;
  }
  if (raw.endsWith("@lid")) return raw;
  const phone = normalizeMx(raw.replace(/\D/g, ""));
  if (!phone) throw new Error("El contacto no tiene un número de WhatsApp válido");

  const knownChatId = current.webChatIdsByPhone.get(phone);
  // Incoming messages and history sync already resolve the WhatsApp LID/JID.
  // Reuse it: querying WhatsApp's contact resolver and enumerating every chat
  // on each send adds avoidable seconds to the common case.
  if (knownChatId) return knownChatId;

  const candidates: string[] = [];

  // En cuentas nuevas WhatsApp Web puede guardar el chat con un LID aunque
  // el CRM conserve el teléfono. whatsapp-web.js expone la conversión en
  // ambos sentidos; usarla evita intentar enviar a un @c.us que no existe.
  const resolver = (
    client as Client & {
      getContactLidAndPhone?: (
        userIds: string[]
      ) => Promise<Array<{ lid?: string; pn?: string }>>;
    }
  ).getContactLidAndPhone;
  if (resolver) {
    try {
      const [resolved] = await resolver.call(client, [`${phone}@c.us`]);
      if (resolved?.lid) {
        candidates.push(resolved.lid);
        console.info(`[whatsapp-web] teléfono ${phone} resuelto a ${resolved.lid}`);
      }
    } catch {
      // Si WhatsApp aún no revela el LID, se intenta con el JID telefónico.
    }
  }

  const phoneChatId = `${phone}@c.us`;
  candidates.push(phoneChatId);

  // No basta con conocer el LID: en algunas sesiones WhatsApp lo devuelve
  // como identidad de contacto, pero el chat sincronizado sigue disponible
  // con el JID telefónico. Preferimos una dirección que exista realmente en
  // la colección de chats para no dejar el mensaje en estado de error.
  const chats = await client.getChats().catch(() => []);
  const availableIds = new Set(
    chats.map((chat) => chat.id._serialized).filter(Boolean)
  );
  const available = candidates.find((candidate) => availableIds.has(candidate));
  const selected = available ?? candidates[0] ?? phoneChatId;
  current.webChatIdsByPhone.set(phone, selected);
  return selected;
}

// Durante el traspaso Chromium puede seguir leyendo el historial. El conector
// activo en la base decide quién recibe los mensajes nuevos.
async function webSigueActivo(current: Runtime): Promise<boolean> {
  if (!lineasWhatsappRust()[current.accountId]) return true;
  if (!current.organizationId) return false;
  const account = await getWhatsappWebAccount(current.organizationId, current.accountId);
  return account?.connector === "web";
}

async function ingestWebMessage(
  current: Runtime,
  message: Message,
  webReceivedAt: number,
  historicalSync = false,
  contexto?: ContextoChatHistorico
): Promise<void> {
  if (!current.organizationId || message.fromMe || message.isStatus || isWhatsappSystemNotice(message)) return;
  if (!historicalSync && !(await webSigueActivo(current))) return;
  const replyTo = await whatsappReplySnapshot(current, message);

  if (isWhatsappGroupJid(message.from)) {
    const [chat, participant, media] = await Promise.all([
      contexto ? Promise.resolve({ name: contexto.nombre }) : message.getChat().catch(() => null),
      !contexto && message.author && current.client
        ? current.client.getContactById(message.author).catch(() => null)
        : Promise.resolve(null),
      mediaFromWebMessage(current, message),
    ]);
    const datos = message as Message & { _data?: { notifyName?: string; pushName?: string } };
    const senderName = participant?.pushname || participant?.name || participant?.shortName
      || (contexto ? datos._data?.notifyName || datos._data?.pushName : null) || null;
    const type = mediaKind(message.type) ?? (media?.kind ?? "text");
    await ingestInboundMessage({
      organizationId: current.organizationId,
      whatsappWebAccountId: current.accountId,
      identity: {
        identity: message.from,
        phone: null,
        waUserId: null,
        profileName: whatsappGroupName(chat?.name, message.from),
        isGroup: true,
      },
      waMessageId: `web:${current.accountId}:${serializedWebMessageId(message)}`,
      type,
      text: whatsappWebMessageText(message),
      senderName,
      timestamp: String(message.timestamp),
      media,
      replyTo,
      historicalSync,
      ...(!historicalSync ? { webReceivedAt } : {}),
    });
    return;
  }

  const [contact, preliminaryIdentity, media] = await Promise.all([
    contexto?.identidad ? Promise.resolve(null) : message.getContact().catch(() => null),
    contexto?.identidad ? Promise.resolve(contexto.identidad) : webIdentityFromMessage(current.client, message.from, null),
    mediaFromWebMessage(current, message),
  ]);
  const identity = preliminaryIdentity ?? await webIdentityFromMessage(
    current.client,
    message.from,
    contact
  );
  if (!identity) return;
  rememberWebChatId(current, identity.phone, identity.identity, identity.chatId);
  const profileName = contexto?.nombreContacto || contact?.pushname || contact?.name || contact?.shortName || null;
  const type = mediaKind(message.type) ?? (media?.kind ?? "text");
  await ingestInboundMessage({
    organizationId: current.organizationId,
    whatsappWebAccountId: current.accountId,
    identity: { identity: identity.identity, phone: identity.phone, waUserId: null, profileName },
    waMessageId: `web:${current.accountId}:${serializedWebMessageId(message)}`,
    type,
    text: whatsappWebMessageText(message),
    timestamp: String(message.timestamp),
    media,
    replyTo,
    historicalSync,
    ...(!historicalSync ? { webReceivedAt } : {}),
  });
  if (!historicalSync) {
    void refreshWhatsappWebProfilePicture(current, identity).catch(() => {});
  }
}

async function ingestWebManualMessage(
  current: Runtime,
  message: Message,
  historicalSync = false,
  contexto?: ContextoChatHistorico
): Promise<void> {
  if (!current.organizationId || !message.fromMe || message.isStatus || isWhatsappSystemNotice(message)) return;
  if (!historicalSync && !(await webSigueActivo(current))) return;
  if (!message.to) return;
  const replyTo = await whatsappReplySnapshot(current, message);

  if (isWhatsappGroupJid(message.to)) {
    const chat = contexto ? { name: contexto.nombre } : await message.getChat().catch(() => null);
    const media = await mediaFromWebMessage(current, message);
    await ingestManualOutboundMessage({
      organizationId: current.organizationId,
      whatsappWebAccountId: current.accountId,
      identity: {
        identity: message.to,
        phone: null,
        waUserId: null,
        profileName: whatsappGroupName(chat?.name, message.to),
        isGroup: true,
      },
      waMessageId: `web:${current.accountId}:${serializedWebMessageId(message)}`,
      type: mediaKind(message.type) ?? (media?.kind ?? "text"),
      text: whatsappWebMessageText(message),
      timestamp: String(message.timestamp),
      media,
      replyTo,
      historicalSync,
    });
    return;
  }

  const contact = !contexto?.identidad && current.client
    ? await current.client.getContactById(message.to).catch(() => null)
    : null;
  const identity = contexto?.identidad ?? await webIdentityFromMessage(current.client, message.to, contact);
  if (!identity) return;
  rememberWebChatId(current, identity.phone, identity.identity, identity.chatId);
  const profileName = contexto?.nombreContacto || contact?.pushname || contact?.name || contact?.shortName || null;
  const media = await mediaFromWebMessage(current, message);

  await ingestManualOutboundMessage({
    organizationId: current.organizationId,
    whatsappWebAccountId: current.accountId,
    identity: { identity: identity.identity, phone: identity.phone, waUserId: null, profileName },
    waMessageId: `web:${current.accountId}:${serializedWebMessageId(message)}`,
    type: mediaKind(message.type) ?? (media?.kind ?? "text"),
    text: whatsappWebMessageText(message),
    timestamp: String(message.timestamp),
    media,
    replyTo,
    historicalSync,
  });
  if (!historicalSync) {
    void refreshWhatsappWebProfilePicture(current, identity).catch(() => {});
  }
}

async function whatsappReplySnapshot(
  current: Runtime,
  message: Message
): Promise<WhatsappReplySnapshot | null> {
  if (!message.hasQuotedMsg) return null;
  const quoted = await message.getQuotedMessage().catch(() => null);
  if (!quoted) return null;
  const type = mediaKind(quoted.type) ?? (quoted.type === "chat" ? "text" : quoted.type);
  return {
    waMessageId: `web:${current.accountId}:${serializedWebMessageId(quoted)}`,
    text: whatsappWebMessageText(quoted),
    senderName: quoted.fromMe ? "Tú" : quoted.author ? "Participante" : "Cliente",
    type,
  };
}

/** Cachea en segundo plano las fotos existentes de chats individuales. */
async function syncWhatsappWebProfilePictures(
  current: Runtime,
  client: Client,
  knownChats?: Awaited<ReturnType<Client["getChats"]>>
): Promise<void> {
  if (!current.organizationId || current.client !== client) return;
  const chats = knownChats ?? await client.getChats();
  const individualChats = chats.filter(
    (chat) =>
      !chat.isGroup &&
      (chat.id._serialized.endsWith("@c.us") || chat.id._serialized.endsWith("@lid"))
  );
  let cached = 0;

  for (let offset = 0; offset < individualChats.length; offset += 4) {
    if (current.client !== client) return;
    const batch = individualChats.slice(offset, offset + 4);
    const results = await Promise.all(
      batch.map(async (chat) => {
        try {
          const contact = await chat.getContact();
          const identity = await webIdentityFromMessage(
            client,
            chat.id._serialized,
            contact
          );
          if (!identity) return false;
          const url = await client.getProfilePicUrl(chat.id._serialized).catch(() => undefined);
          return cacheWhatsappProfilePicture({
            organizationId: current.organizationId!,
            identity: identity.identity,
            phone: identity.phone,
            url,
          });
        } catch {
          // Perfiles privados o chats que desaparecen no deben detener el lote.
          return false;
        }
      })
    );
    cached += results.filter(Boolean).length;
  }
  if (cached > 0) {
    console.info(`[whatsapp-web] ${cached} fotos de perfil sincronizadas en ${current.accountId}`);
  }
}

/** Refresca solo al contacto del mensaje; nunca detiene la ingesta del chat. */
async function refreshWhatsappWebProfilePicture(
  current: Runtime,
  identity: { identity: string; phone: string | null; chatId: string }
): Promise<void> {
  if (isWhatsappWebManualOnly(current.accountId, current.phone)) return;
  const client = current.client;
  if (!client || !current.organizationId || current.state !== "ready") return;
  const url = await client.getProfilePicUrl(identity.chatId).catch(() => undefined);
  await cacheWhatsappProfilePicture({
    organizationId: current.organizationId,
    identity: identity.identity,
    phone: identity.phone,
    url,
  });
}

/**
 * WhatsApp Web puede identificar a una conversación individual como `@lid`
 * (Linked ID) en lugar de `@c.us`. El contacto expone el número telefónico
 * real cuando existe; solo usamos los dígitos del ID como fallback si este es
 * un ID telefónico clásico.
 */
function phoneFromWebContact(
  contact: { number?: string; id?: { server?: string; user?: string } } | null,
  fallbackId: string
): string | null {
  const candidates = [
    contact?.id?.server === "c.us" ? contact.number : null,
    contact?.id?.server === "c.us" ? contact.id.user : null,
    fallbackId.endsWith("@c.us") ? fallbackId.replace(/\D/g, "") : null,
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const phone = normalizeMx(candidate.replace(/\D/g, ""));
    if (phone.length >= 7) return phone;
  }
  return null;
}

async function webIdentityFromMessage(
  client: Client | null,
  messageId: string,
  contact: { number?: string; id?: { server?: string; user?: string } } | null
): Promise<{ identity: string; phone: string | null; chatId: string } | null> {
  const directPhone = phoneFromWebContact(null, messageId);
  if (directPhone) {
    return { identity: directPhone, phone: directPhone, chatId: messageId };
  }

  if (client) {
    const resolver = (
      client as Client & {
        getContactLidAndPhone?: (
          userIds: string[]
        ) => Promise<Array<{ lid?: string; pn?: string }>>;
      }
    ).getContactLidAndPhone;
    if (resolver) {
      try {
        const [resolved] = await resolver.call(client, [messageId]);
        const phone = resolved?.pn
          ? phoneFromWebContact(null, resolved.pn)
          : null;
        if (phone) {
          return {
            // Conservamos el LID como identidad primaria. Si ya existe un
            // contacto con ese LID, la ingesta lo encontrará antes de mirar
            // el teléfono y no abrirá una conversación duplicada.
            identity: messageId.endsWith("@lid") ? messageId : phone,
            phone,
            chatId: resolved?.lid ?? messageId,
          };
        }
      } catch {
        // El contacto puede desaparecer mientras WhatsApp sincroniza; usamos
        // el ID del chat como fallback. Los LID son direcciones válidas para
        // enviar; no deben convertirse en teléfonos inventados.
      }
    }
  }
  const phone = phoneFromWebContact(contact, messageId);
  if (phone) return { identity: phone, phone, chatId: messageId };

  // Las conversaciones nuevas pueden llegar como `123...@lid`. Ese ID es
  // una dirección de chat válida aunque WhatsApp todavía no haya revelado el
  // teléfono. Conservándolo podemos responder desde el CRM sin fabricar un
  // número `@c.us` que WhatsApp rechaza con "No LID for user".
  if (messageId.endsWith("@lid") || messageId.endsWith("@c.us")) {
    return { identity: messageId, phone: null, chatId: messageId };
  }
  return null;
}

function rememberWebChatId(
  current: Runtime,
  phone: string | null,
  identity: string,
  chatId: string
): void {
  const normalizedPhone = phone ?? (
    identity.endsWith("@c.us") ? normalizeMx(identity.replace(/\D/g, "")) : null
  );
  if (normalizedPhone && (chatId.endsWith("@lid") || chatId.endsWith("@c.us"))) {
    current.webChatIdsByPhone.set(normalizedPhone, chatId);
  }
}

function serializedWebMessageId(message: Message): string {
  return whatsappWebMessageId(message.id);
}

/** Convierte el contenido nativo de WhatsApp Web al formato común del CRM. */
async function mediaFromWebMessage(
  current: Runtime,
  message: Message
): Promise<MediaInput | null> {
  const kind = mediaKind(message.type);
  if (kind) return incomingWebFile(message, current.accountId);
  if (message.type === "location" && message.location) {
    return {
      kind: "location",
      waMediaId: null,
      mimeType: null,
      fileName: null,
      caption: null,
      payload: {
        latitude: Number(message.location.latitude),
        longitude: Number(message.location.longitude),
        name: message.location.name,
        address: message.location.address,
      },
      fetchStatus: "available",
    };
  }
  if (message.type === "vcard" || message.type === "multi_vcard") {
    return {
      kind: "contacts",
      waMediaId: null,
      mimeType: null,
      fileName: null,
      caption: null,
      payload: message.vCards,
      fetchStatus: "available",
    };
  }
  return null;
}

/** Una conversación nueva sin línea solo puede heredar una sesión no ambigua. */
export function singleReadyWhatsappWebAccount(organizationId: string): string | null {
  const ready = [...runtimes().values()].filter(
    (session) => session.organizationId === organizationId && session.state === "ready" && !isWhatsappWebAccountSuspended(session.accountId, session.phone) && !isWhatsappWebManualOnly(session.accountId, session.phone)
  );
  return ready.length === 1 ? ready[0]!.accountId : null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function detalleErrorHistorial(error: unknown, chatId: string): string {
  return errorMessage(error)
    .replaceAll(chatId, "[chat]")
    .replace(/\b\d{5,20}@(c\.us|s\.whatsapp\.net|g\.us|lid|broadcast)\b/gi, "[identidad]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[correo]")
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\b\d{7,16}\b/g, "[número]")
    .slice(0, 180) || "Error sin detalle";
}
