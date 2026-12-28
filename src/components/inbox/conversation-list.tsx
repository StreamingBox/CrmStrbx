"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import {
  Bell,
  BellRing,
  Check,
  CheckCheck,
  CalendarDays,
  Eye,
  EyeOff,
  Inbox,
  Megaphone,
  Search,
  Sparkles,
  RefreshCw,
  Tag,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import type { ConversationDto, ConversationTagDto, MessageSearchResultDto } from "@/lib/types";
import { formatContactNumber } from "@/lib/contact-label";
import { etiquetaDeOrigen, titularDeOrigen } from "@/lib/anuncios";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";
import { ChannelBadge } from "@/components/channel-badge";
import { matchesQuery } from "@/lib/search";
import { cn } from "@/lib/utils";
import { ContactAvatar } from "@/components/avatar";
import { ContactNumberLabel } from "@/components/contact-number-label";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { emptyInboxDescription, formatTime, previewText } from "./helpers";
import { CONVERSATION_TAG_STYLES } from "@/lib/conversation-tags";
import { filterConversationsByKind } from "@/lib/whatsapp-groups";
import { filterInboxConversations } from "@/lib/inbox-filters";
import { filterConversationsByInboundDate, todayInInbox } from "@/lib/inbox-date-filter";
import { PendingAttention } from "./pending-attention";
import {
  ConversationContextMenu,
  type ConversationMenuAction,
} from "./conversation-context-menu";

type InboxFilter = "all" | "anuncios" | "favorites" | "archived";
type FilterChip = InboxFilter | "chats" | "groups" | "unread";
type ContextMenuPosition = { id: string; x: number; y: number };
type WhatsappSyncStatus = {
  state: "idle" | "running" | "completed" | "failed";
  chatsFound: number;
  chatsProcessed: number;
  messagesChecked: number;
  errors: number;
};

/* Puntos de etapa: los tokens del tema, no hex copiados del tema claro —
   así siguen al acento white-label y se recalculan en oscuro. */
const STAGE_DOT: Record<string, string> = {
  Nuevo: "var(--text-3)",
  "En conversación": "var(--accent)",
  Interesado: "var(--warning)",
  Cliente: "var(--success)",
  Perdido: "var(--danger)",
};
const STAGE_DOT_FALLBACK = "var(--text-3)";
const SYSTEM_TAG_NAMES = new Set(["archivado", "favoritos"]);
const CONVERSATIONS_BATCH_SIZE = 40;

/**
 * Foco por teclado de chips y selector: el anillo de `ui/button`, acento
 * sólido separado del control (el elegido ya ES del color del acento y un
 * anillo pegado se fundiría con él). El suave de los campos
 * (`ring-brand-soft`) queda a ~1.3:1 del fondo: aquí no hay borde que cambie
 * de color para compensarlo, y se veía menos que el del navegador.
 */
const FOCO_SEPARADO =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function InboxEmptyState({
  onSeeded,
  channels,
}: {
  onSeeded: () => void;
  channels: readonly Channel[];
}) {
  const [seeding, setSeeding] = useState(false);
  const [failed, setFailed] = useState(false);

  async function seed() {
    setSeeding(true);
    const res = await fetch("/api/seed/demo", { method: "POST" }).catch(
      () => null
    );
    setSeeding(false);
    if (res?.ok) onSeeded();
    else setFailed(true);
  }

  return (
    <EmptyState
      icon={Inbox}
      className="h-full"
      title="Sin conversaciones todavía"
      description={emptyInboxDescription(channels.map((ch) => CHANNEL_LABEL[ch]))}
      action={
        !failed && (
          <Button
            size="sm"
            variant="outline"
            disabled={seeding}
            onClick={() => void seed()}
          >
            <Sparkles className="h-4 w-4" strokeWidth={1.7} />
            {seeding ? "Cargando demo…" : "Cargar datos de demostración"}
          </Button>
        )
      }
    />
  );
}

export function ConversationList({
  conversations: conversationsProp,
  channels,
  selectedId,
  loadError,
  onSelect,
  onRetry,
  onWhatsappSyncFinished,
  onSeeded,
  soundEnabled,
  onToggleSound,
  canDelete,
  onContextAction,
  onRequestDelete,
  onTagsChanged,
}: {
  conversations: ConversationDto[] | null;
  /** Canales encendidos en esta instancia (ADR-001). */
  channels: readonly Channel[];
  selectedId: string | null;
  loadError: boolean;
  onSelect: (id: string, messageId?: string) => void;
  onRetry: () => void;
  onWhatsappSyncFinished: () => void;
  onSeeded: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  canDelete: boolean;
  onContextAction: (id: string, action: ConversationMenuAction) => Promise<string | null>;
  onRequestDelete: (conversation: ConversationDto) => void;
  onTagsChanged: () => void;
}) {
  const [query, setQuery] = useState("");
  const [messageSearch, setMessageSearch] = useState<{
    results: MessageSearchResultDto[];
    loading: boolean;
    failed: boolean;
    hasMore: boolean;
  } | null>(null);
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [showHidden, setShowHidden] = useState(false);
  const [kindFilter, setKindFilter] = useState<"all" | "chats" | "groups">("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [dateMode, setDateMode] = useState<"all" | "today" | "date">("all");
  const [today, setToday] = useState(todayInInbox);
  const [chosenDate, setChosenDate] = useState(todayInInbox);
  const [dateRefreshKey, setDateRefreshKey] = useState(0);
  const receivedOn = dateMode === "today" ? today : dateMode === "date" ? chosenDate || null : null;
  const [dateMatches, setDateMatches] = useState<{
    date: string; ids: string[]; loading: boolean; failed: boolean;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);
  const [stage, setStage] = useState<string>("all");
  const [inbox, setInbox] = useState<Channel | "all">("all");
  const [availableTags, setAvailableTags] = useState<ConversationTagDto[]>([]);
  const [tagRefreshKey, setTagRefreshKey] = useState(0);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [markingRead, setMarkingRead] = useState(false);
  const [markReadNotice, setMarkReadNotice] = useState<string | null>(null);
  const [whatsappSync, setWhatsappSync] = useState<WhatsappSyncStatus | null>(null);
  const [whatsappSyncNotice, setWhatsappSyncNotice] = useState<string | null>(null);
  const [syncingWhatsapp, setSyncingWhatsapp] = useState(false);
  const [renderLimit, setRenderLimit] = useState(CONVERSATIONS_BATCH_SIZE);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nextBatchRef = useRef<HTMLLIElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const tagsFilterRef = useRef<HTMLDivElement>(null);
  const tagsPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (dateMode !== "today") return;
    setToday(todayInInbox());
    const timer = window.setInterval(() => setToday(todayInInbox()), 60_000);
    return () => window.clearInterval(timer);
  }, [dateMode]);

  useEffect(() => {
    if (!receivedOn) { setDateMatches(null); return; }
    const controller = new AbortController();
    let running = false;
    setDateMatches({ date: receivedOn, ids: [], loading: true, failed: false });
    const load = async () => {
      if (running) return;
      running = true;
      try {
        const response = await fetch(`/api/conversations/received-on?${new URLSearchParams({ date: receivedOn })}`, {
          signal: controller.signal, cache: "no-store",
        });
        const body = await response.json().catch(() => null) as { conversationIds?: string[] } | null;
        if (!response.ok || !Array.isArray(body?.conversationIds)) throw new Error("No se pudo consultar la fecha");
        if (!controller.signal.aborted) setDateMatches({ date: receivedOn, ids: body.conversationIds, loading: false, failed: false });
      } catch {
        if (!controller.signal.aborted) setDateMatches((previous) => ({
          date: receivedOn, ids: previous?.date === receivedOn ? previous.ids : [], loading: false, failed: true,
        }));
      } finally { running = false; }
    };
    void load();
    // Los entrantes nuevos aparecen con lastInboundAt; esta revisión ligera
    // también incorpora historial antiguo que se sincronice mientras se filtra.
    const timer = window.setInterval(() => void load(), 30_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [receivedOn, dateRefreshKey]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/conversation-tags", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => null) as { tags?: ConversationTagDto[] } | null;
        if (!response.ok || !Array.isArray(payload?.tags)) return;
        setAvailableTags(payload.tags.filter((tag) => !SYSTEM_TAG_NAMES.has(tag.name.trim().toLowerCase())));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [tagRefreshKey]);

  useEffect(() => {
    if (!tagsOpen) return;
    const closeOnPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !tagsFilterRef.current?.contains(target) &&
        !tagsPopoverRef.current?.contains(target)
      ) {
        setTagsOpen(false);
      }
    };
    const closeOnKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTagsOpen(false);
    };
    document.addEventListener("pointerdown", closeOnPointer, true);
    document.addEventListener("keydown", closeOnKey);
    return () => {
      document.removeEventListener("pointerdown", closeOnPointer, true);
      document.removeEventListener("keydown", closeOnKey);
    };
  }, [tagsOpen]);

  async function syncWhatsapp() {
    if (syncingWhatsapp) return;
    setSyncingWhatsapp(true);
    setWhatsappSyncNotice(null);
    try {
      const startResponse = await fetch("/api/whatsapp-web/sync", { method: "POST" });
      const startBody = await startResponse.json().catch(() => null) as {
        sync?: WhatsappSyncStatus;
        error?: { message?: string };
      } | null;
      if (!startResponse.ok || !startBody?.sync) {
        throw new Error(startBody?.error?.message || "No se pudo iniciar la sincronización.");
      }

      let status = startBody.sync;
      setWhatsappSync(status);
      // El proceso corre en el servidor para que la petición no expire cuando
      // WhatsApp tenga cientos de chats que revisar.
      for (let attempt = 0; status.state === "running" && attempt < 300; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        const progressResponse = await fetch("/api/whatsapp-web/sync", { cache: "no-store" });
        const progressBody = await progressResponse.json().catch(() => null) as {
          sync?: WhatsappSyncStatus;
          error?: { message?: string };
        } | null;
        if (!progressResponse.ok || !progressBody?.sync) {
          throw new Error(progressBody?.error?.message || "No se pudo consultar el avance.");
        }
        status = progressBody.sync;
        setWhatsappSync(status);
      }

      if (status.state === "running") {
        setWhatsappSyncNotice("La sincronización sigue en curso en el servidor; puedes continuar usando la Bandeja.");
      } else if (status.state === "failed") {
        setWhatsappSyncNotice("No se pudo completar la sincronización. Revisa que WhatsApp siga conectado e inténtalo de nuevo.");
      } else {
        setWhatsappSyncNotice(
          status.errors > 0
            ? `Sincronización parcial: ${status.chatsProcessed} chats y ${status.messagesChecked} mensajes revisados; ${status.errors} incidencias.`
            : `Sincronización lista: ${status.chatsProcessed} chats y ${status.messagesChecked} mensajes revisados.`
        );
      }
      if (status.state !== "running") {
        onWhatsappSyncFinished();
        setDateRefreshKey((key) => key + 1);
      }
    } catch (error) {
      setWhatsappSyncNotice(error instanceof Error ? error.message : "No se pudo sincronizar WhatsApp.");
    } finally {
      setSyncingWhatsapp(false);
    }
  }

  /**
   * Rescate de lo tecleado ANTES de que hidratara el JS. La caja se pinta en
   * el HTML del servidor, así que se puede escribir en ella mientras carga la
   * página; al montar, React la dejaba vacía y esas pulsaciones se perdían en
   * silencio (el usuario veía la lista entera "sin filtrar"). Por eso el input
   * es NO controlado: el DOM manda y aquí solo adoptamos su valor.
   */
  useEffect(() => {
    const typed = inputRef.current?.value ?? "";
    if (typed) setQuery(typed);
  }, []);

  useEffect(() => {
    const searchText = query.trim();
    if (searchText.length < 2) {
      setMessageSearch(null);
      return;
    }
    const controller = new AbortController();
    setMessageSearch({ results: [], loading: true, failed: false, hasMore: false });
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q: searchText });
      if (receivedOn) params.set("receivedOn", receivedOn);
      if (showHidden) params.set("hidden", "1");
      void fetch(`/api/conversations/search?${params}`, {
        signal: controller.signal,
        cache: "no-store",
      }).then(async (response) => {
        const data = await response.json().catch(() => null) as {
          results?: MessageSearchResultDto[];
          hasMore?: boolean;
        } | null;
        if (!response.ok || !Array.isArray(data?.results)) throw new Error("No se pudo buscar el historial");
        if (controller.signal.aborted) return;
        setMessageSearch({ results: data.results, loading: false, failed: false, hasMore: data.hasMore === true });
      }).catch(() => {
        if (!controller.signal.aborted) setMessageSearch({ results: [], loading: false, failed: true, hasMore: false });
      });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, receivedOn, showHidden]);

  const allConversations = conversationsProp ?? [];
  const loading = conversationsProp === null || Boolean(receivedOn && (dateMatches?.date !== receivedOn || dateMatches.loading));
  const conversations = filterConversationsByInboundDate(
    allConversations, receivedOn, dateMatches?.date === receivedOn ? dateMatches.ids : [],
  );
  const isArchived = (conversation: ConversationDto) =>
    conversation.tags.some((tag) => tag.name.trim().toLowerCase() === "archivado");
  const isFavorite = (conversation: ConversationDto) =>
    conversation.tags.some((tag) => tag.name.trim().toLowerCase() === "favoritos");
  // Solo NOMBRE y TELÉFONO, como cualquier filtro de contactos. Antes también
  // miraba el preview, y como el agente nombra al dueño en sus propios
  // mensajes, buscar ese nombre devolvía media bandeja. Encima era una
  // búsqueda de mensajes a medias: solo el último de cada hilo, no el historial.
  const searched = conversations.filter(
    (c) =>
      matchesQuery(query, {
        text: [c.contact.name, formatContactNumber(c.contact.clientNumber) ?? ""],
        phone: c.contact.phone,
      }) && (stage === "all" || c.stageName === stage)
  );
  // La bandeja elegida es el filtro de AFUERA: "Todas" y "No leídas" cuentan
  // dentro de ella, no sobre la suma de los dos canales.
  const inInbox =
    inbox === "all" ? searched : searched.filter((c) => c.channel === inbox);
  const hiddenInbox = inInbox.filter((c) => Boolean(c.hiddenAt));
  const displayInbox = showHidden
    ? hiddenInbox
    : inInbox.filter((c) => !c.hiddenAt);
  const inboxCount = (ch: Channel) =>
    searched.filter((c) => c.channel === ch && !c.hiddenAt).length;
  const normalInbox = displayInbox.filter((c) => !isArchived(c));
  const archivedInbox = displayInbox.filter(isArchived);
  const favoriteInbox = normalInbox.filter(isFavorite);
  const unreadCount = normalInbox.filter((c) => c.unreadCount > 0).length;
  const chats = filterConversationsByKind(normalInbox, "chats");
  const groups = filterConversationsByKind(normalInbox, "groups");
  // 018: las que abrió un anuncio (o una publicación con botón de WhatsApp).
  const deAnuncios = normalInbox.filter((c) => c.anuncio !== null);
  const visibleWithoutTagFilter =
    filter === "anuncios"
      ? deAnuncios
      : filter === "favorites"
        ? favoriteInbox
        : filter === "archived"
          ? archivedInbox
          : filterInboxConversations(normalInbox, kindFilter, unreadOnly);
  const visible = filterInboxConversations(
    visibleWithoutTagFilter,
    "all",
    false,
    selectedTagIds,
  );
  const visibleUnreadCount = visible.filter((conversation) => conversation.unreadCount > 0).length;
  useEffect(() => {
    setRenderLimit(CONVERSATIONS_BATCH_SIZE);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [query, filter, kindFilter, unreadOnly, stage, inbox, selectedTagIds, receivedOn, showHidden]);

  useEffect(() => {
    const marker = nextBatchRef.current;
    if (!marker || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setRenderLimit((current) => Math.min(current + CONVERSATIONS_BATCH_SIZE, visible.length));
      }
    }, { root: scrollRef.current, rootMargin: "400px" });
    observer.observe(marker);
    return () => observer.disconnect();
  }, [renderLimit, visible.length]);
  // Sin ninguna conversación de anuncio el filtro no aparece: a quien no
  // anuncia no se le pinta un botón que siempre dice 0. Si está elegido, se
  // queda, para poder salir de él aunque el contador baje a cero.
  const filtros: { id: FilterChip; label: string; count: number }[] = [
    { id: "all", label: "Todas", count: normalInbox.length },
    { id: "chats", label: "Chats", count: chats.length },
    { id: "groups", label: "Grupos", count: groups.length },
    { id: "unread", label: "Pendientes por leer", count: unreadCount },
  ];
  if (favoriteInbox.length > 0 || filter === "favorites") {
    filtros.push({ id: "favorites", label: "Favoritos", count: favoriteInbox.length });
  }
  if (archivedInbox.length > 0 || filter === "archived") {
    filtros.push({ id: "archived", label: "Archivados", count: archivedInbox.length });
  }
  if (deAnuncios.length > 0 || filter === "anuncios") {
    filtros.push({ id: "anuncios", label: "Anuncios", count: deAnuncios.length });
  }
  // Con un solo canal encendido no hay bandejas que distinguir: ni marca en
  // los renglones ni filtro. La pantalla queda exactamente como antes de 014.
  const multiChannel = channels.length > 1;

  function selectFilter(next: FilterChip) {
    setMarkReadNotice(null);
    if (next === "all") {
      setDateMode("all");
      setFilter("all");
      setKindFilter("all");
      setUnreadOnly(false);
    } else if (next === "chats" || next === "groups") {
      if (next === "groups") setDateMode("all");
      setFilter("all");
      setKindFilter(next);
    } else if (next === "unread") {
      setFilter("all");
      setUnreadOnly((current) => !current);
    } else {
      setFilter(next);
      setKindFilter("all");
      setUnreadOnly(false);
    }
  }

  function chooseDateMode(next: "all" | "today" | "date") {
    setDateMode(next);
    setMarkReadNotice(null);
    if (next !== "all") {
      setKindFilter("chats");
      setToday(todayInInbox());
      if (!chosenDate) setChosenDate(todayInInbox());
    }
  }

  async function markVisibleUnreadAsRead() {
    const conversationIds = visible
      .filter((conversation) => conversation.unreadCount > 0)
      .map((conversation) => conversation.id);
    if (conversationIds.length === 0 || markingRead) return;

    setMarkingRead(true);
    setMarkReadNotice(null);
    try {
      const response = await fetch("/api/conversations/mark-read", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ conversationIds, syncWhatsappRead: true }),
      });
      const data = await response.json().catch(() => null) as {
        marked?: number;
        whatsappFailures?: number;
        error?: { message?: string };
      } | null;
      if (!response.ok) {
        setMarkReadNotice(data?.error?.message ?? "No se pudieron marcar como leídas.");
        return;
      }
      const marked = typeof data?.marked === "number" ? data.marked : 0;
      const failures = typeof data?.whatsappFailures === "number" ? data.whatsappFailures : 0;
      setMarkReadNotice(failures > 0
        ? `${marked} marcadas; ${failures} chats siguen pendientes porque WhatsApp no confirmó la lectura.`
        : `${marked} conversaciones marcadas como leídas.`);
      onRetry();
    } catch {
      setMarkReadNotice("No se pudieron marcar como leídas. Inténtalo de nuevo.");
    } finally {
      setMarkingRead(false);
    }
  }

  function isFilterSelected(id: FilterChip): boolean {
    if (id === "all") return filter === "all" && kindFilter === "all" && !unreadOnly;
    if (id === "chats" || id === "groups") {
      return filter === "all" && kindFilter === id;
    }
    if (id === "unread") return filter === "all" && unreadOnly;
    return filter === id;
  }

  // Etapas presentes en la bandeja, en el orden en que llegan del pipeline.
  const stages: string[] = [];
  for (const c of normalInbox) {
    if (c.stageName && !stages.includes(c.stageName)) stages.push(c.stageName);
  }

  function clearQuery() {
    if (inputRef.current) inputRef.current.value = "";
    setQuery("");
    inputRef.current?.focus();
  }

  function refreshTagsAndConversations() {
    setTagRefreshKey((current) => current + 1);
    onTagsChanged();
  }

  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  const openContextMenu = useCallback((event: ReactMouseEvent, conversation: ConversationDto) => {
    event.preventDefault();
    const menuWidth = 274;
    const menuHeight = 590;
    setContextMenu({
      id: conversation.id,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8)),
    });
  }, []);

  return (
    <div className="flex h-full flex-col">
      <header className="border-b px-4 pb-3 pt-4">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-[17px] font-bold tracking-tight">Bandeja</h2>
          <span className="font-mono text-[12px] text-text-3">{conversations.length}</span>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => void syncWhatsapp()}
              disabled={syncingWhatsapp}
              aria-label={syncingWhatsapp ? "Sincronizando WhatsApp" : "Revisar los últimos mensajes de WhatsApp"}
              title={
                syncingWhatsapp
                  ? `Sincronizando WhatsApp${whatsappSync ? ` · ${whatsappSync.chatsProcessed}/${whatsappSync.chatsFound} chats` : ""}`
                  : "Revisar los últimos 20 mensajes de cada chat y traer al CRM los que falten"
              }
              className={cn(
                "rounded-full border p-1.5 transition-colors disabled:cursor-wait",
                FOCO_SEPARADO,
                syncingWhatsapp
                  ? "border-brand text-brand"
                  : "border-border-strong text-text-3 hover:bg-accent hover:text-foreground"
              )}
            >
              <RefreshCw className={cn("h-4 w-4", syncingWhatsapp && "animate-spin")} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? "Silenciar notificaciones de mensajes nuevos" : "Activar sonido de mensajes nuevos"}
              title={soundEnabled ? "Silenciar notificaciones de mensajes nuevos" : "Activar sonido de mensajes nuevos"}
              className={cn(
                "rounded-full border p-1.5 transition-colors",
                FOCO_SEPARADO,
                soundEnabled
                  ? "border-success-soft text-success-text hover:bg-success-tint"
                  : "border-border-strong text-text-3 hover:bg-accent hover:text-foreground"
              )}
            >
              {soundEnabled ? (
                <BellRing className="h-4 w-4" strokeWidth={1.8} />
              ) : (
                <Bell className="h-4 w-4" strokeWidth={1.8} />
              )}
            </button>
            {multiChannel && (
              <div className="flex items-center gap-1">
                {channels.map((ch) => {
                  const on = inbox === ch;
                  return (
                    <button
                      key={ch}
                      onClick={() => setInbox(on ? "all" : ch)}
                      aria-pressed={on}
                      title={
                        on
                          ? "Ver todas las bandejas"
                          : `Ver solo ${CHANNEL_LABEL[ch]}`
                      }
                      className={cn(
                        "flex items-center gap-1 rounded-full border py-[3px] pl-[5px] pr-2 text-[11.5px] font-medium transition-colors",
                        FOCO_SEPARADO,
                        on
                          ? "border-brand bg-brand-veil text-foreground"
                          : "text-text-3 hover:bg-accent",
                        inbox !== "all" && !on && "opacity-45"
                      )}
                    >
                      <ChannelBadge
                        channel={ch}
                        className="h-[13px] w-[13px] rounded-[4px]"
                      />
                      {inboxCount(ch)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <PendingAttention onSelect={onSelect} />
          <button
            type="button"
            onClick={() => {
              setShowHidden((current) => !current);
              setFilter("all");
              setKindFilter("all");
              setUnreadOnly(false);
              setSelectedTagIds([]);
            }}
            aria-pressed={showHidden}
            aria-label={showHidden ? "Volver a la bandeja y ocultar conversaciones ocultas" : `Ver ${hiddenInbox.length} conversaciones ocultas`}
            title={showHidden ? "Volver a la bandeja normal" : "Ver conversaciones ocultas para todos"}
            className={cn(
              "mt-2 flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors",
              FOCO_SEPARADO,
              showHidden
                ? "border-brand bg-brand-veil text-foreground"
                : "border-border-strong text-text-2 hover:bg-accent"
            )}
          >
            {showHidden ? <Eye className="h-3.5 w-3.5" aria-hidden /> : <EyeOff className="h-3.5 w-3.5" aria-hidden />}
            {showHidden ? "Bandeja" : "Ocultos"}
            <span className="rounded-full bg-secondary px-1.5 text-[11px] text-text-3">{hiddenInbox.length}</span>
          </button>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-border-strong bg-chip px-3.5 py-[7px] shadow-sm transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand-soft">
          <Search className="h-4 w-4 shrink-0 text-text-3" strokeWidth={1.7} />
          <input
            ref={inputRef}
            placeholder="Buscar chats, teléfonos o mensajes…"
            aria-label="Buscar chats, teléfonos o mensajes"
            defaultValue=""
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent text-[13px] outline-none placeholder:text-text-3"
          />
          {query && (
            <button
              onClick={clearQuery}
              aria-label="Limpiar búsqueda"
              className="shrink-0 rounded-full p-0.5 text-text-3 hover:bg-accent hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
        </div>
        {(syncingWhatsapp || whatsappSyncNotice) && (
          <p role="status" aria-live="polite" className="mt-2 text-[11px] leading-relaxed text-text-3">
            {syncingWhatsapp
              ? `Sincronizando WhatsApp: ${whatsappSync?.chatsProcessed ?? 0}/${whatsappSync?.chatsFound || "…"} chats · ${whatsappSync?.messagesChecked ?? 0} mensajes revisados`
              : whatsappSyncNotice}
          </p>
        )}
      </header>

      {/* Envuelve: con el filtro de anuncios, los tres botones y el selector de
          etapa no caben en una columna de 300-360 px, y el selector se
          aplastaba hasta dejar solo la flecha. */}
      <div className="relative flex flex-wrap items-center gap-x-1.5 gap-y-2 border-b px-4 py-2.5">
        {filtros.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => selectFilter(f.id)}
            aria-pressed={isFilterSelected(f.id)}
            aria-label={f.id === "unread"
              ? `${f.count} conversaciones pendientes por leer`
              : undefined}
            title={f.id === "unread"
              ? "Mostrar chats con mensajes que aún no has leído"
              : undefined}
            className={cn(
              "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-transparent px-3 py-1.5 text-[12.5px] font-semibold transition-colors",
              FOCO_SEPARADO,
              isFilterSelected(f.id)
                ? "border-brand bg-brand text-brand-fg"
                : "bg-chip text-text-2 hover:bg-row-hover"
            )}
          >
            {f.label}
            <span
              className={cn(
                "rounded-full px-1.5 text-[11px]",
                isFilterSelected(f.id) ? "bg-brand-veil" : "bg-secondary text-text-3"
              )}
            >
              {f.count}
            </span>
          </button>
        ))}

        {availableTags.length > 0 && (
          <div ref={tagsFilterRef} className="shrink-0">
            <button
              type="button"
              onClick={() => setTagsOpen((open) => !open)}
              aria-expanded={tagsOpen}
              aria-haspopup="dialog"
              aria-label={selectedTagIds.length
                ? `Filtrar por etiquetas, ${selectedTagIds.length} seleccionadas`
                : "Filtrar por etiquetas"}
              title="Filtrar conversaciones por etiquetas"
              className={cn(
                "flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-[5px] text-[12.5px] font-semibold transition-colors",
                FOCO_SEPARADO,
                selectedTagIds.length > 0
                  ? "border-brand bg-brand text-brand-fg"
                  : "border-border-strong bg-chip text-text-2 hover:border-text-3"
              )}
            >
              <Tag className="h-3.5 w-3.5" strokeWidth={1.8} />
              Etiquetas
              {selectedTagIds.length > 0 && (
                <span className="rounded-full bg-brand-veil px-1.5 text-[11px]">{selectedTagIds.length}</span>
              )}
            </button>
            {tagsOpen && (
              <div
                ref={tagsPopoverRef}
                role="dialog"
                aria-label="Filtrar por etiquetas"
                className="absolute right-2 top-[calc(100%+8px)] z-40 w-[min(280px,calc(100%-16px))] rounded-xl border border-border-strong bg-popover p-2 text-popover-foreground shadow-[0_16px_48px_rgba(0,0,0,.42)]"
              >
                <div className="mb-1 flex items-center justify-between px-1.5 py-1">
                  <span className="text-xs font-semibold">Filtrar por etiquetas</span>
                  {selectedTagIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedTagIds([])}
                      className="rounded px-1.5 py-1 text-[11px] text-text-3 hover:bg-accent hover:text-foreground"
                    >
                      Limpiar
                    </button>
                  )}
                </div>
                <p className="px-1.5 pb-1.5 text-[11px] text-text-3">Se mostrarán chats con cualquiera de las etiquetas elegidas.</p>
                <div className="max-h-64 overflow-y-auto" role="group" aria-label="Etiquetas disponibles">
                  {availableTags.map((tag) => {
                    const checked = selectedTagIds.includes(tag.id);
                    const count = normalInbox.filter((conversation) =>
                      conversation.tags.some((assigned) => assigned.id === tag.id)
                    ).length;
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        aria-pressed={checked}
                        onClick={() => setSelectedTagIds((current) =>
                          checked ? current.filter((id) => id !== tag.id) : [...current, tag.id]
                        )}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className={cn(
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                          checked ? "border-brand bg-brand text-brand-fg" : "border-border-strong"
                        )}>
                          {checked && <Check className="h-3 w-3" strokeWidth={2.5} />}
                        </span>
                        <span className={cn(
                          "min-w-0 flex-1 truncate rounded-full border px-2 py-0.5 font-medium",
                          CONVERSATION_TAG_STYLES[tag.color]
                        )}>
                          {tag.name}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-text-3">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {stages.length > 0 && (
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            aria-label="Filtrar por etapa del embudo"
            className={cn(
              "ml-auto min-w-0 max-w-[42%] truncate rounded-full border px-2 py-[5px] text-[12.5px] font-semibold transition-colors",
              FOCO_SEPARADO,
              stage === "all"
                ? "border-border-strong bg-chip text-text-2 hover:border-text-3"
                : "border-brand bg-brand text-brand-fg"
            )}
          >
            <option value="all">Toda etapa</option>
            {stages.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        )}
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 border-t border-border pt-2">
          <CalendarDays className="h-4 w-4 shrink-0 text-text-3" strokeWidth={1.7} />
          <select
            aria-label="Filtrar chats por fecha de mensajes recibidos"
            value={dateMode}
            onChange={(event) => chooseDateMode(event.target.value as "all" | "today" | "date")}
            className={cn(
              "min-w-0 flex-1 rounded-full border bg-chip px-2.5 py-[5px] text-[12px] font-semibold text-text-2",
              FOCO_SEPARADO, receivedOn ? "border-brand" : "border-border-strong",
            )}
          >
            <option value="all">Sin filtro de fecha</option>
            <option value="today">Me escribieron hoy</option>
            <option value="date">Elegir fecha…</option>
          </select>
          {receivedOn && (
            <button type="button" onClick={() => chooseDateMode("all")} aria-label="Quitar filtro de fecha"
              className={cn("shrink-0 rounded-full p-1 text-text-3 hover:bg-accent hover:text-foreground", FOCO_SEPARADO)}>
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          {dateMode === "date" && (
            <input type="date" aria-label="Fecha en que el cliente escribió" value={chosenDate}
              onChange={(event) => setChosenDate(event.target.value)}
              className={cn("w-full min-w-0 max-w-full rounded-lg border border-border-strong bg-chip px-2.5 py-1.5 text-xs text-text-2", FOCO_SEPARADO)} />
          )}
          {receivedOn && <p className="w-full text-[11px] text-text-3">Solo chats individuales · hora de Colombia</p>}
          {receivedOn && dateMatches?.failed && (
            <p role="alert" className="w-full text-xs text-danger-text">
              No se pudo actualizar el filtro de fecha.{" "}
              <button type="button" className="underline" onClick={() => setDateRefreshKey((key) => key + 1)}>Reintentar</button>
            </p>
          )}
        </div>
      </div>
      {unreadOnly && visibleUnreadCount > 0 && (
        <div className="flex flex-col items-end gap-1 border-b px-4 py-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={markingRead}
            onClick={() => void markVisibleUnreadAsRead()}
            title={`Marcar las ${visibleUnreadCount} conversaciones visibles como leídas`}
            aria-label={`Marcar ${visibleUnreadCount} conversaciones no leídas como leídas`}
          >
            <CheckCheck className="h-4 w-4" strokeWidth={1.8} />
            {markingRead ? "Marcando…" : `Marcar como leídas (${visibleUnreadCount})`}
          </Button>
          {markReadNotice && <span role="status" className="text-right text-[11px] text-text-3">{markReadNotice}</span>}
        </div>
      )}
      {markReadNotice && (!unreadOnly || visibleUnreadCount === 0) && (
        <p role="status" className="border-b px-4 py-2 text-right text-[11px] text-text-3">{markReadNotice}</p>
      )}

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        {messageSearch && (
          <section aria-label="Resultados en mensajes" className="border-b border-border">
            <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
              <h3 className="min-w-0 truncate text-[12px] font-semibold text-text-2">
                Mensajes que contienen “{query.trim()}”
              </h3>
              {!messageSearch.loading && !messageSearch.failed && messageSearch.results.length > 0 && (
                <span className="shrink-0 text-[10px] text-text-3">
                  {messageSearch.results.length}{messageSearch.hasMore ? "+" : ""}
                </span>
              )}
            </div>
            {messageSearch.loading ? (
              <p role="status" className="px-4 pb-3 text-xs text-text-3">Buscando en las conversaciones…</p>
            ) : messageSearch.failed ? (
              <p role="alert" className="px-4 pb-3 text-xs text-danger-text">No se pudo buscar en los mensajes. Inténtalo de nuevo.</p>
            ) : messageSearch.results.length === 0 ? (
              <p className="px-4 pb-3 text-xs text-text-3">No encontramos esa palabra en los mensajes.</p>
            ) : (
              <ul className="pb-1">
                {messageSearch.results.map((result) => (
                  <li key={`${result.conversationId}:${result.messageId}`} className="border-t border-border/70">
                    <button
                      type="button"
                      onClick={() => onSelect(result.conversationId, result.messageId)}
                      className="w-full px-4 py-2.5 text-left transition-colors hover:bg-row-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <span className="mb-1 flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 truncate text-[12px] font-semibold">
                          {multiChannel && <ChannelBadge channel={result.channel} className="h-3 w-3 rounded-[3px]" />}
                          <span className="truncate">{result.contactName}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-text-3">{formatTime(result.createdAt)}</span>
                      </span>
                      <span className="line-clamp-2 block break-words text-[11.5px] leading-relaxed text-text-2">
                        <span className="text-text-3">{result.direction === "out" ? "Tú: " : ""}</span>
                        {result.text || (result.type === "sticker" ? "Sticker" : "Adjunto")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {messageSearch.hasMore && !messageSearch.loading && (
              <p className="px-4 pb-2 text-[10px] text-text-3">Mostrando las coincidencias más relevantes. Afina la búsqueda para ver otras.</p>
            )}
          </section>
        )}
        {loading ? (
          loadError ? (
            <div className="flex flex-col items-center gap-3 p-6 text-center">
              <p className="text-xs text-danger-text" role="alert">
                No se pudieron cargar las conversaciones.
              </p>
              <Button size="sm" variant="outline" onClick={onRetry}>
                Reintentar
              </Button>
            </div>
          ) : (
            <p className="p-6 text-center text-xs text-text-3">Cargando…</p>
          )
        ) : allConversations.length === 0 ? (
          <InboxEmptyState onSeeded={onSeeded} channels={channels} />
        ) : visible.length === 0 && query.trim().length >= 2 ? null : visible.length === 0 ? (
          <p className="p-6 text-center text-xs text-text-3">
            {/* 028: un canal en el que nadie ha escrito no es una búsqueda fallida. */}
            {receivedOn
              ? "No hay chats que te hayan escrito en esa fecha con los filtros elegidos."
              : unreadOnly
                ? "No hay chats con mensajes pendientes por leer que coincidan con los filtros elegidos."
              : showHidden && hiddenInbox.length === 0
                ? "No hay conversaciones ocultas."
              : kindFilter === "groups" && groups.length === 0 && filter === "all"
              ? "No hay grupos sincronizados. Conecta o recarga la sesión QR para actualizar la lista."
              : kindFilter === "chats" && chats.length === 0 && filter === "all"
                ? "No hay chats individuales para este filtro."
                : filter === "favorites"
                  ? "Todavía no hay chats en Favoritos."
                  : filter === "archived"
                    ? "No hay chats archivados."
                : inbox !== "all" &&
                  !query &&
                  filter === "all" &&
                  stage === "all" &&
                  !conversations.some((c) => c.channel === inbox)
                ? `Nadie ha escrito por ${CHANNEL_LABEL[inbox]} todavía.`
                : "Sin resultados para este filtro."}
          </p>
        ) : (
          <ul aria-label="Conversaciones">
            {visible.slice(0, renderLimit).map((c, index) => {
              const unread = c.unreadCount > 0;
              const active = selectedId === c.id;
              return (
                <li
                  key={c.id}
                  data-conversation-id={c.id}
                  aria-posinset={index + 1}
                  aria-setsize={visible.length}
                  className="relative"
                  onContextMenu={(event) => openContextMenu(event, c)}
                >
                  {active && (
                    <span className="absolute inset-y-0 left-0 w-[3px] bg-brand" />
                  )}
                  <button
                    onClick={() => onSelect(c.id)}
                    className={cn(
                      "flex w-full items-start gap-3 px-4 py-[var(--row-py)] text-left transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      active ? "bg-[var(--bg-active)]" : "hover:bg-row-hover"
                    )}
                  >
                    <span className="relative shrink-0">
                      <ContactAvatar
                        name={c.contact.name}
                        seed={c.contact.id}
                        contactId={c.contact.id}
                        photoUrl={c.contact.profilePhotoUrl}
                        size="lg"
                      />
                      {c.windowPolicyApplies && c.windowOpen && (
                        <span className="absolute bottom-0 right-0 h-[11px] w-[11px] rounded-full border-[2.5px] border-background bg-success" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          {multiChannel && <ChannelBadge channel={c.channel} />}
                          {c.contact.isGroup && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-info-soft bg-info-tint px-1.5 py-0.5 text-[11px] font-medium text-info-text">
                              <UsersRound className="h-3 w-3" strokeWidth={1.7} />
                              Grupo
                            </span>
                          )}
                          {c.contact.isGroup && c.whatsappAccount && (
                            <span
                              className="max-w-[72px] shrink-0 truncate rounded-full border border-border-strong bg-chip px-1.5 py-0.5 text-[11px] font-medium text-text-2"
                              title={`Línea: ${c.whatsappAccount.label}`}
                            >
                              {c.whatsappAccount.label}
                            </span>
                          )}
                          <span
                            className={cn(
                              "truncate text-sm",
                              unread ? "font-[680]" : "font-semibold"
                            )}
                          >
                            <ContactNumberLabel
                              clientNumber={c.contact.clientNumber}
                              countryFlag={c.contact.countryFlag}
                              name={c.contact.name}
                              isReseller={c.contact.isReseller}
                              resellerNumber={c.contact.resellerNumber}
                            />
                          </span>
                        </span>
                        <span
                          className={cn(
                            "shrink-0 font-mono text-[11.5px] tracking-[0.02em]",
                            unread ? "font-semibold text-brand-ink" : "text-text-3"
                          )}
                        >
                          {formatTime(c.lastMessageAt)}
                        </span>
                      </span>
                      <span className="mt-0.5 flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-sm",
                            unread ? "font-medium text-text-2" : "text-text-3"
                          )}
                        >
                          {c.contact.clientNumber !== null
                            ? `${c.contact.name} · ${previewText(c.preview)}`
                            : previewText(c.preview)}
                        </span>
                        {unread && (
                          <span className="flex h-[20px] min-w-[20px] shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-[11px] font-semibold text-brand-fg">
                            {c.unreadCount}
                          </span>
                        )}
                      </span>
                      <span className="mt-1.5 flex items-center gap-1.5">
                        {c.stageName && (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-chip px-2 py-0.5 text-[11.5px] font-medium text-text-2">
                            <span
                              className="h-[7px] w-[7px] rounded-full"
                              style={{
                                background: STAGE_DOT[c.stageName] ?? STAGE_DOT_FALLBACK,
                              }}
                            />
                            {c.stageName}
                          </span>
                        )}
                        {c.handoffAt && (
                          <span
                            aria-label="Atención humana"
                            title="Atención humana"
                            className="inline-flex h-[21px] w-[21px] items-center justify-center rounded-full border border-warning-soft bg-warning-tint text-warning-text"
                          >
                            <UserRound className="h-3.5 w-3.5" strokeWidth={1.9} />
                          </span>
                        )}
                        {c.hiddenAt && (
                          <span aria-label="Conversación oculta" title="Conversación oculta para todos" className="inline-flex h-[21px] w-[21px] items-center justify-center rounded-full border border-border-strong bg-chip text-text-3">
                            <EyeOff className="h-3.5 w-3.5" strokeWidth={1.8} />
                          </span>
                        )}
                        {c.anuncio && (
                          <span
                            className="inline-flex min-w-0 items-center gap-1 rounded-full border border-info-soft bg-info-tint px-2 py-0.5 text-[11.5px] text-info-text"
                            title={titularDeOrigen(c.anuncio.headline, c.anuncio.sourceType)}
                          >
                            <Megaphone className="h-3 w-3 shrink-0" strokeWidth={1.7} />
                            <span className="truncate">
                              {etiquetaDeOrigen(c.anuncio.sourceType)}
                              {c.anuncio.headline ? ` · ${c.anuncio.headline}` : ""}
                            </span>
                          </span>
                        )}
                      </span>
                      {c.tags.length > 0 && (
                        <span className="mt-1.5 flex flex-wrap gap-1">
                          {c.tags.map((tag) => (
                            <span
                              key={tag.id}
                              title={tag.name}
                              className={cn(
                                "max-w-full truncate rounded-full border px-2 py-0.5 text-[11px] font-medium leading-tight",
                                CONVERSATION_TAG_STYLES[tag.color]
                              )}
                            >
                              {tag.name}
                            </span>
                          ))}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
            {renderLimit < visible.length && (
              <li ref={nextBatchRef} className="px-4 py-3 text-center">
                <Button size="sm" variant="outline" onClick={() => setRenderLimit((current) => current + CONVERSATIONS_BATCH_SIZE)}>
                  Mostrar más conversaciones
                </Button>
              </li>
            )}
          </ul>
        )}
      </div>
      {contextMenu && conversations.find((conversation) => conversation.id === contextMenu.id) && (
        <ConversationContextMenu
          key={contextMenu.id}
          conversation={conversations.find((conversation) => conversation.id === contextMenu.id)!}
          x={contextMenu.x}
          y={contextMenu.y}
          canDelete={canDelete}
          onClose={closeContextMenu}
          onAction={onContextAction}
          onDelete={onRequestDelete}
          onTagsChanged={refreshTagsAndConversations}
        />
      )}
    </div>
  );
}
