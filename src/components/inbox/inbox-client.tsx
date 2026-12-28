"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BellRing, ChevronDown, ChevronLeft, ChevronUp, Download, Headset, KeyRound, MoreHorizontal, PanelRight, ShoppingCart, X } from "lucide-react";
import { cn, formatPhone } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ContactAvatar } from "@/components/avatar";
import type { ConversationDto, ConversationReactivationDto, MessageDto } from "@/lib/types";
import { ContactNumberLabel } from "@/components/contact-number-label";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";
import { ChannelBadge } from "@/components/channel-badge";
import { useEvents } from "@/components/use-events";
import { useNavigationCache } from "@/components/navigation-cache";
import { ConversationList } from "./conversation-list";
import { DeleteConversationDialog } from "./delete-conversation-dialog";
import type { ConversationMenuAction } from "./conversation-context-menu";
import { MessageThread } from "./message-thread";
import { Composer } from "./composer";
import { ContactPanel } from "./contact-panel";
import type { CustomerRenewalTarget } from "./customer-profile";
import { ConversationSaleDialog } from "./conversation-sale-dialog";
import { ChatAppearanceMenu } from "./chat-appearance-menu";
import { ConversationSyncButton } from "./conversation-sync-button";
import { StreamingBoxCodesClient } from "@/components/sales/streaming-box-codes-client";
import { StreamingBoxSupportClient } from "@/components/sales/streaming-box-support-client";
import { combinarMensajes, ordenarMensajes } from "@/lib/message-order";
import { createCoalescedRefresh, mergeConversationUpdates } from "@/lib/inbox-refresh";
import { loadChatTheme, loadChatWallpaper, type ChatThemeId } from "@/lib/chat-appearance";
import { ATTENTION_REASON_LABELS, type ModelHandoffDetail } from "@/lib/automation-status";

/**
 * Texto que ya salió del compositor pero cuyo POST todavía viaja. Existe solo
 * en el cliente: se pinta como burbuja "enviando" para que escribir el
 * siguiente renglón no espere a Meta (~1,5 s de ida y vuelta).
 */
type PendingOut = {
  id: string;
  conversationId: string;
  text: string;
  createdAt: string;
  replyToMessageId?: string;
  replyToText?: string | null;
  replyToSenderName?: string | null;
  replyToType?: string | null;
};

type AttentionNotice = {
  key: string;
  conversationId: string;
  contactName: string;
  reason: ModelHandoffDetail;
  expiresAt: number;
};

type HiloCargado = {
  conversationId: string | null;
  messages: MessageDto[];
  loading: boolean;
  error: boolean;
  hasMore?: boolean;
  before?: string | null;
  loadingOlder?: boolean;
  earlierError?: boolean;
  hasNewer?: boolean;
  after?: string | null;
  loadingNewer?: boolean;
};

/**
 * `xl` es el umbral donde caben las tres columnas (lista + hilo + detalles).
 * Debajo, el panel de detalles flota sobre el hilo. Debe coincidir con el
 * breakpoint `xl:` que usan las clases de la sección de detalles.
 */
const PANEL_MEDIA_QUERY = "(min-width: 1280px)";
const isWideEnoughForPanel = () =>
  typeof window !== "undefined" && window.matchMedia(PANEL_MEDIA_QUERY).matches;

function findSupportSubscriptionId(messages: MessageDto[]) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.direction !== "in" || !message.text) continue;
    const match = message.text.match(/\bID(?:\s+de\s+(?:cuenta|suscripci[oó]n))?\s*[:#]\s*(\d{1,12})\b/i);
    if (match?.[1]) return match[1];
  }
  return "";
}

export function InboxClient({
  channels,
  canDelete = false,
  canSellAccounts = false,
}: {
  channels: readonly Channel[];
  /** 026 — Eliminar es irreversible: solo quien administra ve la opción. */
  canDelete?: boolean;
  /** La venta también requiere una sesión admin activa de Streaming Box. */
  canSellAccounts?: boolean;
}) {
  const multiChannel = channels.length > 1;
  const snapshots = useNavigationCache();
  const [conversations, setConversations] = useState<ConversationDto[] | null>(
    () => snapshots.get<ConversationDto[]>("inbox:conversations") ?? null
  );
  const [conversationLoadError, setConversationLoadError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [chatAppearance, setChatAppearance] = useState<{
    conversationId: string | null;
    theme: ChatThemeId;
    wallpaperUrl: string | null;
  }>({ conversationId: null, theme: "classic", wallpaperUrl: null });
  const wallpaperUrlRef = useRef<string | null>(null);
  const wallpaperLoadTokenRef = useRef(0);
  const draftsByConversationRef = useRef(new Map<string, string>());
  const [replyToMessage, setReplyToMessage] = useState<MessageDto | null>(null);
  const [focusedMessageId, setFocusedMessageId] = useState<string | null>(null);
  const [editingMessage, setEditingMessage] = useState<MessageDto | null>(null);
  const [saleConversation, setSaleConversation] = useState<ConversationDto | null>(null);
  const [saleDialogOpen, setSaleDialogOpen] = useState(false);
  const [saleRenewalTarget, setSaleRenewalTarget] = useState<CustomerRenewalTarget | null>(null);
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportCodesTarget, setSupportCodesTarget] = useState<{
    conversation: ConversationDto;
    subscriptionId: string;
    mode: "codes" | "support";
  } | null>(null);
  const [supportCodesMinimized, setSupportCodesMinimized] = useState(false);
  const [supportCodeBusy, setSupportCodeBusy] = useState(false);
  const [supportCodeCloseAt, setSupportCodeCloseAt] = useState<number | null>(null);
  const [composerFocusRequest, setComposerFocusRequest] = useState(0);
  const [hilo, setHilo] = useState<HiloCargado>({
    conversationId: null, messages: [], loading: false, error: false,
  });
  const messages = useMemo(
    () => hilo.conversationId === selectedId ? hilo.messages : [],
    [hilo.conversationId, hilo.messages, selectedId]
  );
  const [pending, setPending] = useState<PendingOut[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<ConversationDto | null>(null);
  const [inboxNotice, setInboxNotice] = useState<string | null>(null);
  const [attentionNotices, setAttentionNotices] = useState<AttentionNotice[]>([]);
  useEffect(() => {
    const timers = attentionNotices.map((notice) => window.setTimeout(() => {
      setAttentionNotices((current) => current.filter((item) => item.key !== notice.key));
    }, Math.max(0, notice.expiresAt - Date.now())));
    return () => timers.forEach(window.clearTimeout);
  }, [attentionNotices]);
  // Arranca cerrado: en pantallas angostas el panel de detalles es un cajón
  // ENCIMA del hilo, así que abrirlo por defecto taparía la conversación. El
  // efecto de abajo lo abre solo si de veras hay tres columnas de ancho.
  const [panelOpen, setPanelOpen] = useState(false);
  // Se incrementa con cada evento SSE que puede cambiar la etapa/lead o el
  // estado del agente: el panel de detalles lo observa y refetch en vivo.
  const [detailRev, setDetailRev] = useState(0);

  useEffect(() => {
    const conversationId = selectedId;
    const loadToken = ++wallpaperLoadTokenRef.current;
    setChatAppearance({
      conversationId,
      theme: conversationId ? loadChatTheme(conversationId) : "classic",
      wallpaperUrl: null,
    });
    if (!conversationId) return;
    let active = true;
    void loadChatWallpaper(conversationId).then((image) => {
      if (!active || loadToken !== wallpaperLoadTokenRef.current || !image) return;
      const url = URL.createObjectURL(image);
      wallpaperUrlRef.current = url;
      setChatAppearance((current) => current.conversationId === conversationId
        ? { ...current, wallpaperUrl: url }
        : current);
    }).catch(() => {});
    return () => {
      active = false;
      wallpaperLoadTokenRef.current += 1;
      if (wallpaperUrlRef.current) URL.revokeObjectURL(wallpaperUrlRef.current);
      wallpaperUrlRef.current = null;
    };
  }, [selectedId]);

  const updateChatTheme = useCallback((theme: ChatThemeId) => {
    setChatAppearance((current) => ({
      conversationId: selectedId,
      theme,
      wallpaperUrl: current.conversationId === selectedId ? current.wallpaperUrl : null,
    }));
  }, [selectedId]);

  const updateChatWallpaper = useCallback((image: Blob | null) => {
    wallpaperLoadTokenRef.current += 1;
    if (wallpaperUrlRef.current) URL.revokeObjectURL(wallpaperUrlRef.current);
    const wallpaperUrl = image ? URL.createObjectURL(image) : null;
    wallpaperUrlRef.current = wallpaperUrl;
    setChatAppearance((current) => ({
      conversationId: selectedId,
      theme: current.conversationId === selectedId ? current.theme : selectedId ? loadChatTheme(selectedId) : "classic",
      wallpaperUrl,
    }));
  }, [selectedId]);

  useEffect(() => {
    if (supportCodeCloseAt === null) return;
    const timer = window.setTimeout(() => {
      setSupportCodesTarget(null);
      setSupportCodesMinimized(false);
      setSupportCodeBusy(false);
      setSupportCodeCloseAt(null);
    }, Math.max(0, supportCodeCloseAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [supportCodeCloseAt]);

  const closeSupportCodes = useCallback(() => {
    if (supportCodeBusy) return;
    setSupportCodeCloseAt(null);
    setSupportCodesMinimized(false);
    setSupportCodesTarget(null);
  }, [supportCodeBusy]);
  const minimizeSupportCodes = useCallback(() => {
    setSupportCodesMinimized(true);
    setComposerFocusRequest((request) => request + 1);
  }, []);

  useEffect(() => {
    if (!isWideEnoughForPanel()) return;
    setPanelOpen(localStorage.getItem("vocero.panelOpen") !== "false");
  }, []);
  const togglePanel = useCallback((open: boolean) => {
    setPanelOpen(open);
    // La preferencia es de escritorio: abrir el cajón en el teléfono no debe
    // reescribir cómo queda la Bandeja en la computadora.
    if (isWideEnoughForPanel()) {
      localStorage.setItem("vocero.panelOpen", String(open));
    }
  }, []);
  const selectedIdRef = useRef<string | null>(null);
  const escapePressedAtRef = useRef<number | null>(null);
  const messageRequestRef = useRef<AbortController | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const soundOscillatorsRef = useRef(new Set<OscillatorNode>());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(true);
  useEffect(() => () => messageRequestRef.current?.abort(), []);
  useEffect(() => {
    const enabled = localStorage.getItem("vocero.inboxSoundEnabled") !== "false";
    soundEnabledRef.current = enabled;
    setSoundEnabled(enabled);
  }, []);
  useEffect(() => {
    const unlockAudio = () => {
      const AudioContextConstructor = window.AudioContext;
      if (!AudioContextConstructor) return;
      const context = audioContextRef.current ?? new AudioContextConstructor();
      audioContextRef.current = context;
      if (context.state === "running") return;
      void context.resume().then(() => {
        if (context.state === "running") {
          window.removeEventListener("pointerdown", unlockAudio);
          window.removeEventListener("keydown", unlockAudio);
        }
      }).catch(() => {});
    };
    window.addEventListener("pointerdown", unlockAudio, { passive: true });
    window.addEventListener("keydown", unlockAudio);
    return () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
      audioContextRef.current?.close().catch(() => {});
      audioContextRef.current = null;
    };
  }, []);
  const playIncomingChatSound = useCallback(() => {
    if (!soundEnabledRef.current) return;
    const context = audioContextRef.current;
    if (!context || context.state !== "running") return;
    for (const [frequency, offset] of [[880, 0], [1174, 0.14]] as const) {
      const oscillator = context.createOscillator();
      const volume = context.createGain();
      const start = context.currentTime + offset;
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(0.8, start + 0.015);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);
      oscillator.connect(volume);
      volume.connect(context.destination);
      soundOscillatorsRef.current.add(oscillator);
      oscillator.onended = () => soundOscillatorsRef.current.delete(oscillator);
      oscillator.start(start);
      oscillator.stop(start + 0.13);
    }
  }, []);
  const playAttentionSound = useCallback(() => {
    if (!soundEnabledRef.current) return;
    const context = audioContextRef.current;
    if (!context || context.state !== "running") return;
    for (const [frequency, offset] of [[660, 0], [880, 0.16], [660, 0.32]] as const) {
      const oscillator = context.createOscillator();
      const volume = context.createGain();
      const start = context.currentTime + offset;
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(0.55, start + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.15);
      oscillator.connect(volume);
      volume.connect(context.destination);
      soundOscillatorsRef.current.add(oscillator);
      oscillator.onended = () => soundOscillatorsRef.current.delete(oscillator);
      oscillator.start(start);
      oscillator.stop(start + 0.16);
    }
  }, []);
  const toggleSound = useCallback(async () => {
    if (soundEnabledRef.current) {
      soundEnabledRef.current = false;
      setSoundEnabled(false);
      localStorage.setItem("vocero.inboxSoundEnabled", "false");
      for (const oscillator of soundOscillatorsRef.current) oscillator.stop();
      soundOscillatorsRef.current.clear();
      return;
    }
    soundEnabledRef.current = true;
    setSoundEnabled(true);
    localStorage.setItem("vocero.inboxSoundEnabled", "true");
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) return;
    const context = audioContextRef.current ?? new AudioContextConstructor();
    audioContextRef.current = context;
    await context.resume().catch(() => {});
    if (context.state === "running") playIncomingChatSound();
  }, [playIncomingChatSound]);
  const lastFetchRef = useRef<string | null>(null);
  const conversationRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changedConversationIds = useRef(new Set<string>());
  const detailRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tmpSeq = useRef(0);
  // Los envíos salen en fila: el compositor ya no espera, pero WhatsApp debe
  // recibir "hola" antes que el renglón siguiente. Sin esta cadena, dos POST
  // simultáneos pueden llegar a Meta en desorden.
  const sendQueue = useRef<Promise<unknown>>(Promise.resolve());

  const refetchConversations = useMemo(() => createCoalescedRefresh(async (full) => {
    const complete = full || !lastFetchRef.current || changedConversationIds.current.size > 100;
    const ids = complete ? [] : [...changedConversationIds.current];
    changedConversationIds.current.clear();
    const since = complete ? null : lastFetchRef.current;
    const url = ids.length ? `/api/conversations?ids=${encodeURIComponent(ids.join(","))}`
      : since ? `/api/conversations?since=${encodeURIComponent(since)}` : "/api/conversations";
    const res = await fetch(url, { cache: "no-store" }).catch(() => null);
    if (!res?.ok) {
      lastFetchRef.current = null;
      setConversationLoadError(true);
      return;
    }
    try {
      const data = (await res.json()) as {
        conversations?: ConversationDto[];
        syncedAt?: string;
      };
      if (!Array.isArray(data.conversations)) {
        lastFetchRef.current = null;
        setConversationLoadError(true);
        return;
      }
      const updates = data.conversations;
      setConversations((current) => {
        const next = complete ? updates : mergeConversationUpdates(current, updates);
        snapshots.set("inbox:conversations", next);
        return next;
      });
      setConversationLoadError(false);
      if (!ids.length) lastFetchRef.current = data.syncedAt && Number.isFinite(Date.parse(data.syncedAt))
        ? data.syncedAt : null;
    } catch {
      lastFetchRef.current = null;
      setConversationLoadError(true);
    }
  }), [snapshots]);

  const scheduleConversationRefetch = useCallback((id?: string) => {
    if (id) changedConversationIds.current.add(id);
    if (conversationRefreshTimer.current) return;
    conversationRefreshTimer.current = setTimeout(() => {
      conversationRefreshTimer.current = null;
      void refetchConversations();
    }, 100);
  }, [refetchConversations]);
  useEffect(() => () => {
    if (conversationRefreshTimer.current) clearTimeout(conversationRefreshTimer.current);
    if (detailRefreshTimer.current) clearTimeout(detailRefreshTimer.current);
  }, []);

  const scheduleDetailRefresh = useCallback(() => {
    if (detailRefreshTimer.current) return;
    detailRefreshTimer.current = setTimeout(() => {
      detailRefreshTimer.current = null;
      setDetailRev((value) => value + 1);
    }, 250);
  }, []);

  const refetchMessages = useCallback(async (conversationId: string, replace = false, fullHistory = false, aroundMessageId?: string) => {
    if (selectedIdRef.current !== conversationId) return;
    messageRequestRef.current?.abort();
    const request = new AbortController();
    messageRequestRef.current = request;
    const params = new URLSearchParams();
    if (!fullHistory) params.set("limit", "80");
    if (aroundMessageId) params.set("around", aroundMessageId);
    const res = await fetch(
      `/api/conversations/${conversationId}/messages${params.size ? `?${params}` : ""}`,
      { signal: request.signal, cache: "no-store" }
    ).catch(() => null);
    const data = res?.ok
      ? await res.json().catch(() => null) as {
          messages?: MessageDto[]; hasMore?: boolean; nextBefore?: string | null;
          hasNewer?: boolean; nextAfter?: string | null;
        } | null
      : null;
    if (request.signal.aborted || selectedIdRef.current !== conversationId) return;
    setHilo((current) => {
      if (request.signal.aborted || selectedIdRef.current !== conversationId || current.conversationId !== conversationId) return current;
      if (!Array.isArray(data?.messages)) {
        return { ...current, loading: false, error: true };
      }
      return {
        ...current,
        conversationId,
        messages: combinarMensajes(
          replace ? [] : current.messages.filter((m) => m.conversationId === conversationId),
          data.messages.filter((m) => m.conversationId === conversationId)
        ),
        loading: false,
        error: false,
        ...((fullHistory || replace || current.messages.length === 0) ? {
          hasMore: data.hasMore === true, before: data.nextBefore ?? null,
          hasNewer: data.hasNewer === true, after: data.nextAfter ?? null,
        } : {}),
      };
    });
  }, []);

  const loadEarlierMessages = useCallback(async () => {
    const conversationId = selectedIdRef.current;
    if (!conversationId || hilo.conversationId !== conversationId || !hilo.before || hilo.loadingOlder) return;
    setHilo((current) => ({ ...current, loadingOlder: true, earlierError: false }));
    const response = await fetch(
      `/api/conversations/${conversationId}/messages?limit=80&before=${encodeURIComponent(hilo.before)}`,
      { cache: "no-store" }
    ).catch(() => null);
    const data = response?.ok ? await response.json().catch(() => null) as {
      messages?: MessageDto[]; hasMore?: boolean; nextBefore?: string | null;
    } | null : null;
    setHilo((current) => {
      if (current.conversationId !== conversationId || selectedIdRef.current !== conversationId) return current;
      if (!Array.isArray(data?.messages)) return { ...current, loadingOlder: false, earlierError: true };
      return { ...current, messages: combinarMensajes(current.messages, data.messages),
        hasMore: data.hasMore === true, before: data.nextBefore ?? null,
        loadingOlder: false, earlierError: false };
    });
  }, [hilo]);

  const loadLaterMessages = useCallback(async () => {
    const conversationId = selectedIdRef.current;
    if (!conversationId || hilo.conversationId !== conversationId || !hilo.after || hilo.loadingNewer) return;
    setHilo((current) => ({ ...current, loadingNewer: true }));
    const params = new URLSearchParams({ limit: "80", after: hilo.after });
    const response = await fetch(
      `/api/conversations/${encodeURIComponent(conversationId)}/messages?${params}`,
      { cache: "no-store" }
    ).catch(() => null);
    const data = response?.ok ? await response.json().catch(() => null) as {
      messages?: MessageDto[]; hasNewer?: boolean; nextAfter?: string | null;
    } | null : null;
    setHilo((current) => {
      if (current.conversationId !== conversationId || selectedIdRef.current !== conversationId) return current;
      if (!Array.isArray(data?.messages)) return { ...current, loadingNewer: false };
      return { ...current, messages: combinarMensajes(current.messages, data.messages),
        hasNewer: data.hasNewer === true, after: data.nextAfter ?? null, loadingNewer: false };
    });
  }, [hilo]);

  useEffect(() => {
    void refetchConversations();
  }, [refetchConversations]);

  const select = useCallback(
    (id: string, messageId?: string) => {
      // Invalidar el hilo ANTES del render y de cualquier respuesta pendiente.
      messageRequestRef.current?.abort();
      setComposerFocusRequest((request) => request + 1);
      selectedIdRef.current = id;
      setSelectedId(id);
      setFocusedMessageId(messageId ?? null);
      setReplyToMessage(null);
      setEditingMessage(null);
      setHilo({ conversationId: id, messages: [], loading: true, error: false });
      void refetchMessages(id, false, false, messageId);
      void fetch("/api/conversations/mark-read", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ conversationIds: [id], syncWhatsappRead: true }),
      });
    },
    [refetchMessages]
  );

  const returnToConversationList = useCallback(() => {
    messageRequestRef.current?.abort();
    selectedIdRef.current = null;
    setSelectedId(null);
    setFocusedMessageId(null);
    setHilo({ conversationId: null, messages: [], loading: false, error: false });
    setReplyToMessage(null);
    setEditingMessage(null);
  }, []);

  useEffect(() => {
    if (!selectedId) {
      escapePressedAtRef.current = null;
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        escapePressedAtRef.current = null;
        return;
      }
      if (event.repeat) return;

      const target = event.target;
      const isInsideDismissibleUi = target instanceof Element && Boolean(
        target.closest(
          '[role="dialog"], [role="alertdialog"], [role="menu"], [aria-label="Cerrar el menú"]'
        )
      );
      if (event.defaultPrevented || isInsideDismissibleUi) {
        escapePressedAtRef.current = null;
        return;
      }

      const now = performance.now();
      const previous = escapePressedAtRef.current;
      if (previous !== null && now - previous <= 650) {
        escapePressedAtRef.current = null;
        event.preventDefault();
        event.stopPropagation();
        returnToConversationList();
        return;
      }
      escapePressedAtRef.current = now;
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [returnToConversationList, selectedId]);

  /** 026 — Saca una conversación eliminada de todo lo que esta pestaña recuerda. */
  const quitarConversacion = useCallback((id: string) => {
    draftsByConversationRef.current.delete(id);
    setConversations((prev) => prev?.filter((c) => c.id !== id) ?? prev);
    setPending((prev) => prev.filter((p) => p.conversationId !== id));
    if (selectedIdRef.current === id) {
      messageRequestRef.current?.abort();
      selectedIdRef.current = null;
      setSelectedId(null);
      setHilo({ conversationId: null, messages: [], loading: false, error: false });
    }
  }, []);

  // Enlace directo desde Contactos/Pipeline: /inbox?contact=<id>
  const searchParams = useSearchParams();
  const contactParam = searchParams.get("contact");
  useEffect(() => {
    if (!contactParam || selectedIdRef.current) return;
    const match = conversations?.find((c) => c.contact.id === contactParam);
    if (match) select(match.id);
  }, [contactParam, conversations, select]);

  useEvents({
    onMessageNew: ({ conversationId, message, isGroup }) => {
      const incoming = message as MessageDto;
      if (incoming.direction === "in" && isGroup === false) {
        playIncomingChatSound();
      }
      if (selectedIdRef.current === conversationId) {
        const m = incoming;
        if (m.conversationId !== conversationId) return;
        setHilo((current) => current.conversationId === conversationId
          ? { ...current, messages: combinarMensajes(current.messages, [m]) }
          : current);
        void fetch("/api/conversations/mark-read", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ conversationIds: [conversationId], syncWhatsappRead: true }),
        });
        scheduleDetailRefresh();
      }
      scheduleConversationRefetch(conversationId);
    },
    onMessageStatus: ({ conversationId, messageId, status, error }) => {
      if (selectedIdRef.current !== conversationId) return;
      setHilo((current) => current.conversationId !== conversationId ? current : ({
        ...current,
        messages: current.messages.map((m) =>
          m.id === messageId
            ? {
                ...m,
                status: status as MessageDto["status"],
                error: error ?? null,
              }
            : m
        ),
      }));
    },
    onMessageUpdated: ({ conversationId, message }) => {
      scheduleConversationRefetch(conversationId);
      if (selectedIdRef.current !== conversationId) return;
      const updated = message as MessageDto;
      if (updated.conversationId !== conversationId) return;
      setHilo((current) => current.conversationId !== conversationId ? current : ({
        ...current,
        messages: current.messages.map((existing) =>
          existing.id === updated.id ? updated : existing
        ),
      }));
    },
    onConversationUpdated: ({ conversation, attentionRequired }) => {
      const updatedId = (conversation as { id?: string } | null)?.id;
      scheduleConversationRefetch(updatedId);
      if (updatedId && attentionRequired) {
        const contactName = conversations?.find((item) => item.id === updatedId)?.contact.name || "Un chat";
        const notice = {
          key: `${updatedId}:${Date.now()}`,
          conversationId: updatedId,
          contactName,
          reason: attentionRequired.reason,
          expiresAt: Date.now() + 20_000,
        };
        setAttentionNotices((current) => [...current.filter((item) => item.conversationId !== updatedId), notice].slice(-3));
        playAttentionSound();
      }
      // Los eventos de otros chats/grupos no deben cancelar la carga actual.
      if (updatedId && updatedId === selectedIdRef.current) {
        scheduleDetailRefresh();
      }
    },
    onConversationCleared: ({ conversationId }) => {
      void refetchConversations();
      if (selectedIdRef.current !== conversationId) return;
      setHilo({ conversationId, messages: [], loading: false, error: false });
      void refetchMessages(conversationId, true);
    },
    onContactAvatarUpdated: ({ contactId, profilePhotoUrl }) => {
      setConversations((current) =>
        current?.map((conversation) =>
          conversation.contact.id === contactId
            ? {
                ...conversation,
                contact: { ...conversation.contact, profilePhotoUrl },
              }
            : conversation
        ) ?? current
      );
    },
    onConversationDeleted: ({ conversationId }) => {
      // 026: la eliminó alguien del equipo (o esta misma pestaña). Se quita
      // ya, sin esperar al refetch, para que nadie le escriba a un hilo que
      // no existe.
      quitarConversacion(conversationId);
      void refetchConversations();
    },
    onReconnect: () => {
      // Catch-up tras reconexión (contrato sse.md): refetch completo.
      void refetchConversations(true);
      if (selectedIdRef.current) void refetchMessages(selectedIdRef.current);
      setDetailRev((v) => v + 1);
    },
  });

  const selected = conversations?.find((c) => c.id === selectedId) ?? null;

  /**
   * Hilo visible = lo confirmado + lo que aún viaja. El mensaje real puede
   * llegar por refetch o por SSE antes de que retiremos el provisional, así
   * que cada pendiente se empareja con UN mensaje real (no por texto suelto:
   * mandar "hola" dos veces seguidas no debe borrar la segunda burbuja).
   */
  const thread = useMemo(() => {
    const propios = pending.filter((p) => p.conversationId === selectedId);
    if (propios.length === 0) return messages;
    const emparejados = new Set<string>();
    const visibles = propios.filter((p) => {
      const real = messages.find(
        (m) =>
          !emparejados.has(m.id) &&
          m.direction === "out" &&
          m.text === p.text &&
          (m.replyToMessageId ?? undefined) === (p.replyToMessageId ?? undefined) &&
          Date.parse(m.createdAt) >= Date.parse(p.createdAt) - 60_000
      );
      if (real) emparejados.add(real.id);
      return !real;
    });
    if (visibles.length === 0) return messages;
    return ordenarMensajes([
      ...messages,
      ...visibles.map<MessageDto>((p) => ({
        id: p.id,
        conversationId: p.conversationId,
        direction: "out",
        type: "text",
        text: p.text,
        senderName: null,
        status: "pending",
        error: null,
        aiGenerated: false,
        origin: "operator",
        replyToMessageId: p.replyToMessageId ?? null,
        replyToText: p.replyToText ?? null,
        replyToSenderName: p.replyToSenderName ?? null,
        replyToType: p.replyToType ?? null,
        editedAt: null,
        media: null,
        createdAt: p.createdAt,
      })),
    ]);
  }, [messages, pending, selectedId]);

  /**
   * El compositor NO espera a que esto termine: limpia su campo al instante y
   * aquí se pinta la burbuja "enviando". Si el envío falla, la burbuja se
   * retira y el error vuelve al compositor, que devuelve el texto — un mensaje
   * jamás se pierde en silencio.
   */
  const sendText = useCallback(
    async (text: string, replyToMessageId?: string): Promise<string | null> => {
      const conversationId = selectedIdRef.current;
      if (!conversationId) return "Sin conversación seleccionada";
      const quoted = replyToMessageId
        ? messages.find((message) => message.id === replyToMessageId)
        : undefined;

      const tmpId = `tmp_${++tmpSeq.current}`;
      setPending((prev) => [
        ...prev,
        {
          id: tmpId,
          conversationId,
          text,
          createdAt: new Date().toISOString(),
          ...(replyToMessageId ? {
            replyToMessageId,
            replyToText: quoted?.text ?? null,
            replyToSenderName: quoted?.senderName ?? null,
            replyToType: quoted?.type ?? null,
          } : {}),
        },
      ]);
      const drop = () => setPending((prev) => prev.filter((p) => p.id !== tmpId));

      const run = async (): Promise<string | null> => {
        const res = await fetch(`/api/conversations/${conversationId}/messages`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text, ...(replyToMessageId ? { replyToMessageId } : {}) }),
        }).catch(() => null);
        if (!res) {
          drop();
          return "Sin conexión con el servidor";
        }
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          drop();
          return data?.error?.message ?? "No se pudo enviar el mensaje";
        }
        // Primero traer el mensaje real, después quitar el provisional: al
        // revés, la burbuja parpadearía.
        await refetchMessages(conversationId);
        drop();
        void refetchConversations();
        return null;
      };

      const queued = sendQueue.current.then(run, run);
      sendQueue.current = queued.catch(() => null);
      return queued;
    },
    [messages, refetchMessages, refetchConversations]
  );

  const deleteWhatsappMessage = useCallback(async (message: MessageDto): Promise<string | null> => {
    const conversationId = message.conversationId;
    const response = await fetch(
      `/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(message.id)}/delete`,
      { method: "POST" }
    ).catch(() => null);
    if (!response) return "Sin conexión con el servidor";
    const payload = await response.json().catch(() => null) as {
      message?: MessageDto;
      error?: { message?: string };
    } | null;
    if (!response.ok) return payload?.error?.message ?? "No se pudo eliminar el mensaje para todos";
    if (!payload?.message) return "WhatsApp eliminó el mensaje, pero la respuesta del CRM llegó incompleta. Actualiza el chat.";

    setHilo((current) => current.conversationId !== conversationId
      ? current
      : {
          ...current,
          messages: current.messages.map((existing) =>
            existing.id === payload.message!.id ? payload.message! : existing
          ),
        });
    void refetchConversations();
    return null;
  }, [refetchConversations]);

  const patchConversation = useCallback(
    async (patch: { aiEnabled?: boolean; reactivate?: boolean; resumePending?: boolean }) => {
      const conversationId = selectedIdRef.current;
      if (!conversationId) return {};
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      }).catch(() => { throw new Error("No se pudo conectar con el servidor. Reintenta."); });
      const data = await response.json().catch(() => null) as {
        conversation?: ConversationDto | null;
        error?: { message?: string };
        reactivation?: ConversationReactivationDto;
      } | null;
      if (!response.ok) throw new Error(data?.error?.message ?? "No se pudo cambiar el control del chat. Reintenta.");
      const updatedConversation = data?.conversation;
      if (updatedConversation?.id === conversationId) {
        // El refetch incremental puede omitir cambios ocurridos en el mismo
        // segundo que su cursor. El PATCH ya trae el estado confirmado.
        setConversations((current) => current?.map((conversation) =>
          conversation.id === conversationId ? updatedConversation : conversation
        ) ?? current);
        setDetailRev((revision) => revision + 1);
      } else {
        await refetchConversations(true);
      }
      return { reactivation: data?.reactivation };
    },
    [refetchConversations]
  );

  const openConversationSupport = useCallback(async (conversation: ConversationDto, mode: "codes" | "support") => {
    if (supportBusy) return;
    if (!conversation.handoffAt) {
      setSupportBusy(true);
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversation.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ handoff: true }),
      }).catch(() => null);
      if (!response) {
        setInboxNotice("No hay conexión con el servidor. No se pudo pasar el chat a soporte.");
        setSupportBusy(false);
        return;
      }
      const payload = await response.json().catch(() => null) as { error?: { message?: string } } | null;
      if (!response.ok) {
        setInboxNotice(payload?.error?.message ?? "No se pudo pasar el chat a soporte.");
        setSupportBusy(false);
        return;
      }
      void refetchConversations();
      setDetailRev((revision) => revision + 1);
      setSupportBusy(false);
    }
    if (!canSellAccounts) {
      setInboxNotice("Estos módulos requieren una sesión administradora de Streaming Box.");
      return;
    }
    setSupportCodeCloseAt(null);
    setSupportCodesMinimized(false);
    setSupportCodeBusy(false);
    setSupportCodesTarget({ conversation, subscriptionId: findSupportSubscriptionId(thread), mode });
  }, [canSellAccounts, refetchConversations, supportBusy, thread]);

  const contextAction = useCallback(
    async (id: string, action: ConversationMenuAction): Promise<string | null> => {
      const response = await fetch(`/api/conversations/${id}/actions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      }).catch(() => null);
      if (!response) return "Sin conexión con el servidor";
      const payload = await response.json().catch(() => null) as {
        error?: { message?: string };
        warning?: string;
      } | null;
      if (!response.ok) return payload?.error?.message ?? "No se pudo completar la acción";

      if (payload?.warning) setInboxNotice(payload.warning);
      if (action === "toggleHidden" && selectedIdRef.current === id) {
        returnToConversationList();
      }
      if (action === "clear") {
        setHilo((current) => current.conversationId === id
          ? { conversationId: id, messages: [], loading: false, error: false }
          : current);
        if (selectedIdRef.current === id) void refetchMessages(id, true);
      }
      void refetchConversations();
      if (selectedIdRef.current === id && action !== "clear" && action !== "toggleHidden") {
        setDetailRev((revision) => revision + 1);
      }
      return null;
    },
    [refetchConversations, refetchMessages, returnToConversationList]
  );

  /** 026 — Deletes a CRM thread, optionally mirroring delete in WhatsApp Web. */
  const deleteConversation = useCallback(
    async (
      id: string,
      alsoContact: boolean,
      removeFromWhatsapp: boolean
    ): Promise<string | null> => {
      const params = new URLSearchParams();
      if (alsoContact) params.set("contacto", "1");
      if (removeFromWhatsapp) params.set("whatsapp", "1");
      const suffix = params.size ? `?${params.toString()}` : "";
      const res = await fetch(`/api/conversations/${id}${suffix}`, { method: "DELETE" }).catch(() => null);
      if (!res) return "Sin conexión con el servidor";
      // 404 = otra persona la eliminó primero: para quien lo pidió, ya está.
      if (!res.ok && res.status !== 404) {
        const data = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        return data?.error?.message ?? "No se pudo eliminar la conversación";
      }
      const result = await res.json().catch(() => null) as { whatsappWarning?: string } | null;
      if (result?.whatsappWarning) setInboxNotice(result.whatsappWarning);
      quitarConversacion(id);
      void refetchConversations();
      return null;
    },
    [quitarConversacion, refetchConversations]
  );

  const confirmContextDelete = useCallback(async (alsoContact: boolean) => {
    if (!deleteTarget) return "Sin conversación seleccionada";
    const error = await deleteConversation(deleteTarget.id, alsoContact, true);
    if (!error) setDeleteTarget(null);
    return error;
  }, [deleteConversation, deleteTarget]);

  return (
    <div className="flex h-full min-h-0">
      {/* Móvil: una columna a la vez. La lista cede la pantalla completa al
          hilo en cuanto hay conversación elegida (patrón maestro-detalle). */}
      <section
        className={cn(
          "w-full min-h-0 shrink-0 overflow-hidden border-r md:w-[300px] lg:w-[360px]",
          selected && "max-md:hidden"
        )}
      >
        <ConversationList
          conversations={conversations}
          channels={channels}
          selectedId={selectedId}
          loadError={conversationLoadError}
          onSelect={select}
          onRetry={() => void refetchConversations()}
          onWhatsappSyncFinished={() => {
            void refetchConversations(true);
            if (selectedIdRef.current) {
              void refetchMessages(selectedIdRef.current, true);
            }
          }}
          onSeeded={() => void refetchConversations()}
          soundEnabled={soundEnabled}
          onToggleSound={() => void toggleSound()}
          canDelete={canDelete}
          onContextAction={contextAction}
          onRequestDelete={setDeleteTarget}
          onTagsChanged={() => void refetchConversations()}
        />
      </section>

      <section
        key={selectedId ?? "sin-conversacion"}
        className={cn(
          "isolate flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
          !selected && "max-md:hidden"
        )}
      >
        {selected ? (
          <>
            <header className="flex items-center justify-between gap-1 border-b bg-background px-2 py-2.5 md:px-4">
              {/* Volver a la lista: en móvil el hilo ocupa toda la pantalla. */}
              <button
                onClick={returnToConversationList}
                aria-label="Volver a las conversaciones"
                className="shrink-0 rounded-md p-1.5 text-text-2 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onClick={() => togglePanel(!panelOpen)}
                aria-label={`${panelOpen ? "Ocultar" : "Mostrar"} detalles de ${selected.contact.name || "la conversación"}`}
                aria-expanded={panelOpen}
                aria-controls="conversation-details-panel"
                className="flex min-w-0 flex-1 items-center gap-3 rounded-md p-1 text-left hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ContactAvatar
                  name={selected.contact.name}
                  seed={selected.contact.id}
                  contactId={selected.contact.id}
                  photoUrl={selected.contact.profilePhotoUrl}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="flex min-w-0 items-center gap-1.5 text-[15px] font-bold leading-tight tracking-tight">
                    {multiChannel && <ChannelBadge channel={selected.channel} />}
                    <span className="truncate">
                      <ContactNumberLabel
                        clientNumber={selected.contact.clientNumber}
                        countryFlag={selected.contact.countryFlag}
                        name={selected.contact.name}
                        isReseller={selected.contact.isReseller}
                        resellerNumber={selected.contact.resellerNumber}
                      />
                    </span>
                  </p>
                  <p
                    className={cn(
                      "mt-0.5 font-mono text-[10.5px] tracking-[0.04em]",
                      selected.windowPolicyApplies && selected.windowOpen
                        ? "font-medium text-success-text"
                        : selected.windowPolicyApplies && selected.humanWindow?.open
                          ? "font-medium text-info-text"
                          : "text-text-3"
                    )}
                  >
                    {selected.windowPolicyApplies && selected.windowOpen
                      ? "ventana abierta"
                      : selected.windowPolicyApplies && selected.humanWindow?.open
                        ? // 024: pasadas 24 h en Instagram o Messenger solo
                          // contesta una persona. No se llama «atención
                          // humana»: eso ya es el traspaso, con la IA en pausa.
                          "ventana humana"
                        : selected.whatsappAccount
                        ? `${selected.whatsappAccount.label}${selected.whatsappAccount.phone ? ` · +${selected.whatsappAccount.phone}` : ""}`
                        : selected.contact.phone
                        ? formatPhone(selected.contact.phone)
                        : // Instagram no tiene teléfono: decir "Sin teléfono"
                          // sería contestar una pregunta que nadie hizo.
                          CHANNEL_LABEL[selected.channel]}
                  </p>
                </div>
              </button>
              {selected.channel === "whatsapp" && !selected.windowPolicyApplies && <ConversationSyncButton
                key={selected.id} conversationId={selected.id} onSynced={async () => {
                  await refetchMessages(selected.id);
                  scheduleConversationRefetch(selected.id);
                  scheduleDetailRefresh();
                }} />}
              {canSellAccounts && selected.channel === "whatsapp" && !selected.contact.isGroup && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 px-2.5 md:px-3"
                  aria-label={`Vender una cuenta a ${selected.contact.name || "este contacto"}`}
                  title={
                    !(selected.contact.whatsappAddressAvailable ?? Boolean(selected.contact.phone))
                      ? "Abrir venta; este chat no tiene un destino de WhatsApp utilizable"
                      : selected.windowPolicyApplies && !selected.windowOpen
                        ? "Abrir venta; no se podrá confirmar mientras la ventana de WhatsApp esté cerrada"
                      : "Vender una cuenta y enviar los datos a este chat"
                  }
                  onClick={() => {
                    setSaleRenewalTarget(null);
                    setSaleConversation(selected);
                    setSaleDialogOpen(true);
                  }}
                >
                  <ShoppingCart className="h-4 w-4" aria-hidden />
                  <span className="hidden sm:inline">Venta</span>
                </Button>
              )}
              {canSellAccounts && selected.channel === "whatsapp" && !selected.contact.isGroup && (
                <Button
                  type="button"
                  size="sm"
                  className="hidden shrink-0 px-2.5 sm:inline-flex md:px-3"
                  variant={selected.handoffAt ? "secondary" : "outline"}
                  aria-label="Abrir soporte de cuenta"
                  title="Reportar un problema de cuenta y gestionar el reemplazo"
                  disabled={supportBusy}
                  onClick={() => void openConversationSupport(selected, "support")}
                >
                  <Headset className="h-4 w-4" aria-hidden />
                  <span className="hidden sm:inline 2xl:hidden">Soporte</span>
                  <span className="hidden 2xl:inline">Soporte de cuenta</span>
                </Button>
              )}
              {canSellAccounts && selected.channel === "whatsapp" && !selected.contact.isGroup && (
                <Button type="button" size="sm" variant="outline" className="hidden shrink-0 px-2.5 sm:inline-flex md:px-3"
                  aria-label="Abrir códigos de acceso" title="Solicitar un código temporal y enviarlo a este chat"
                  disabled={supportBusy} onClick={() => void openConversationSupport(selected, "codes")}>
                  <KeyRound className="h-4 w-4" aria-hidden />
                  <span className="hidden sm:inline 2xl:hidden">Códigos</span>
                  <span className="hidden 2xl:inline">Códigos de acceso</span>
                </Button>
              )}
              <details className="relative shrink-0">
                  <summary aria-label="Más acciones de la conversación" title="Más acciones"
                    className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-full border border-border-strong text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                    <MoreHorizontal className="h-5 w-5" aria-hidden />
                  </summary>
                  <div className="absolute right-0 top-full z-[60] mt-1 w-[min(18rem,calc(100vw-1rem))] overflow-hidden rounded-lg border border-border-strong bg-popover text-popover-foreground shadow-pop">
                    <ChatAppearanceMenu
                      key={selected.id}
                      conversationId={selected.id}
                      theme={chatAppearance.conversationId === selected.id ? chatAppearance.theme : "classic"}
                      wallpaperUrl={chatAppearance.conversationId === selected.id ? chatAppearance.wallpaperUrl : null}
                      onThemeChange={updateChatTheme}
                      onWallpaperChange={updateChatWallpaper}
                    />
                    <a
                      href={`/api/conversations/${encodeURIComponent(selected.id)}/export`}
                      className="flex min-h-11 w-full items-center gap-2.5 px-3 text-left text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Download className="h-4 w-4" aria-hidden /> Exportar conversación (.txt)
                    </a>
                    {canSellAccounts && selected.channel === "whatsapp" && !selected.contact.isGroup && <>
                    <div className="my-1 border-t border-border sm:hidden" />
                    <div className="sm:hidden">
                    <button type="button" disabled={supportBusy}
                      onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); void openConversationSupport(selected, "support"); }}
                      className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
                      <Headset className="h-4 w-4" aria-hidden /> Soporte de cuenta
                    </button>
                    <button type="button" disabled={supportBusy}
                      onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); void openConversationSupport(selected, "codes"); }}
                      className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
                      <KeyRound className="h-4 w-4" aria-hidden /> Códigos de acceso
                    </button>
                    </div>
                    </>}
                  </div>
              </details>
              <button
                type="button"
                onClick={() => togglePanel(!panelOpen)}
                aria-label={panelOpen ? "Ocultar detalles" : "Mostrar detalles"}
                aria-expanded={panelOpen}
                aria-controls="conversation-details-panel"
                className="shrink-0 rounded-full border border-border-strong p-1.5 text-text-3 transition-colors hover:border-text-3 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <PanelRight className="h-4 w-4" strokeWidth={1.7} />
              </button>
            </header>
            <MessageThread
              key={selected.id}
              conversationId={selected.id}
              chatTheme={chatAppearance.conversationId === selected.id ? chatAppearance.theme : "classic"}
              wallpaperUrl={chatAppearance.conversationId === selected.id ? chatAppearance.wallpaperUrl : null}
              reactionsEnabled={selected.channel === "whatsapp" && Boolean(selected.whatsappAccount)}
              isGroup={selected.contact.isGroup}
              messages={thread}
              loading={hilo.conversationId === selected.id && hilo.loading}
              loadError={hilo.conversationId === selected.id && hilo.error}
              onRetry={() => void refetchMessages(selected.id)}
              hasMore={hilo.hasMore}
              loadingOlder={hilo.loadingOlder}
              earlierError={hilo.earlierError}
              onLoadEarlier={() => void loadEarlierMessages()}
              hasNewer={hilo.hasNewer}
              loadingNewer={hilo.loadingNewer}
              onLoadLater={() => void loadLaterMessages()}
              focusMessageId={focusedMessageId}
              onFocusMessageHandled={(messageId) => setFocusedMessageId((current) => current === messageId ? null : current)}
              onLoadQuoted={() => refetchMessages(selected.id, false, true)}
              onReply={(message) => {
                setEditingMessage(null);
                setReplyToMessage(message);
                setComposerFocusRequest((request) => request + 1);
              }}
              onEdit={(message) => {
                setReplyToMessage(null);
                setEditingMessage(message);
                setComposerFocusRequest((request) => request + 1);
              }}
              onDelete={deleteWhatsappMessage}
            />
            <Composer
              // 028: uno por conversación. Sin la llave, el borrador, el adjunto
              // elegido y el panel abierto pasaban a la siguiente conversación.
              key={selected.id}
              conversation={selected}
              focusRequest={composerFocusRequest}
              draftText={draftsByConversationRef.current.get(selected.id) ?? ""}
              onDraftChange={(text) => {
                if (text) draftsByConversationRef.current.set(selected.id, text);
                else draftsByConversationRef.current.delete(selected.id);
              }}
              replyToMessage={replyToMessage}
              editingMessage={editingMessage}
              onCancelMessageAction={() => {
                setReplyToMessage(null);
                setEditingMessage(null);
              }}
              onSend={sendText}
              onSent={() => {
                if (selectedIdRef.current)
                  void refetchMessages(selectedIdRef.current);
                void refetchConversations();
              }}
            />
          </>
        ) : (
          <div className="thread-bg flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
            <p className="font-serif text-[24px] italic leading-tight text-text-2">
              Elige una conversación para ver el hilo
            </p>
            <p className="kicker">Bandeja · tiempo real</p>
          </div>
        )}
      </section>

      {/* Velo del cajón de detalles (solo donde no caben tres columnas). */}
      {panelOpen && selected && (
        <button
          aria-label="Cerrar los detalles"
          tabIndex={-1}
          onClick={() => togglePanel(false)}
          className="fixed inset-0 z-30 bg-overlay xl:hidden"
        />
      )}

      <section
        id="conversation-details-panel"
        className={cn(
          "shrink-0 overflow-hidden border-l transition-[width] duration-200",
          // Debajo de xl no hay ancho para una tercera columna: el panel se
          // vuelve un cajón que entra desde la derecha, encima del hilo.
          "max-xl:fixed max-xl:inset-y-0 max-xl:right-0 max-xl:z-40 max-xl:w-auto max-xl:bg-popover max-xl:transition-transform",
          panelOpen && selected
            ? "w-[320px] max-xl:translate-x-0 max-xl:shadow-pop"
            : "w-0 border-l-0 max-xl:translate-x-full"
        )}
      >
        {selected && (
          <div className="h-full w-[320px] max-xl:w-[min(320px,88vw)]">
            <ContactPanel
              key={selected.id}
              conversation={selected}
              refreshKey={detailRev}
              onPatchConversation={patchConversation}
              onDeleteConversation={canDelete
                ? (alsoContact) => deleteConversation(selected.id, alsoContact, false)
                : undefined}
              onTagsChanged={() => void refetchConversations()}
              onRenew={canSellAccounts && selected.channel === "whatsapp" && !selected.contact.isGroup
                ? (target) => {
                    setSaleConversation(selected);
                    setSaleRenewalTarget(target);
                    setSaleDialogOpen(true);
                  }
                : undefined}
              onClose={() => togglePanel(false)}
            />
          </div>
        )}
      </section>
      {attentionNotices.length > 0 && (
        <div className="fixed right-4 top-20 z-[121] flex w-[min(21rem,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
          {attentionNotices.map((notice) => (
            <div key={notice.key} role="status" className="attention-notice-fade rounded-xl border border-warning-soft bg-warning-tint p-2.5 text-warning-text shadow-xl">
              <div className="flex items-start gap-2.5">
                <BellRing className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">La IA pasó un chat a atención humana</p>
                  <p className="mt-0.5 truncate text-xs">{notice.contactName} · {ATTENTION_REASON_LABELS[notice.reason] ?? "El agente requiere tu atención"}</p>
                  <button
                    type="button"
                    className="mt-2 text-xs font-semibold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => {
                      select(notice.conversationId);
                      setAttentionNotices((current) => current.filter((item) => item.key !== notice.key));
                    }}
                  >
                    Abrir chat
                  </button>
                </div>
                <button
                  type="button"
                  aria-label="Descartar aviso de atención"
                  className="shrink-0 rounded p-0.5 opacity-80 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => setAttentionNotices((current) => current.filter((item) => item.key !== notice.key))}
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {inboxNotice && (
        <div role="status" className="fixed bottom-4 right-4 z-[120] flex max-w-sm items-start gap-3 rounded-lg border bg-popover px-4 py-3 text-sm text-popover-foreground shadow-xl">
          <span>{inboxNotice}</span>
          <button type="button" aria-label="Cerrar aviso" className="shrink-0 text-text-3 hover:text-foreground" onClick={() => setInboxNotice(null)}>×</button>
        </div>
      )}
      {deleteTarget && canDelete && (
        <DeleteConversationDialog
          contactName={deleteTarget.contact.name}
          allowContactDelete={!deleteTarget.contact.isGroup}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={confirmContextDelete}
        />
      )}
      {canSellAccounts && saleConversation && (
        <ConversationSaleDialog
          conversation={saleConversation}
          open={saleDialogOpen}
          renewalTarget={saleRenewalTarget}
          onSaleRegistered={() => setDetailRev((value) => value + 1)}
          onOpenChange={(open) => {
            setSaleDialogOpen(open);
            if (!open) setSaleRenewalTarget(null);
          }}
        />
      )}
      {supportCodesTarget && (
        <>
        <div
          style={{ display: supportCodesMinimized ? "none" : "flex" }}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-overlay p-2 backdrop-blur-sm sm:p-5"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (supportCodeBusy) minimizeSupportCodes();
            else closeSupportCodes();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="support-codes-title"
            className="flex max-h-[96dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border-strong bg-popover shadow-pop sm:max-h-[92dvh]"
            onKeyDown={(event) => {
              if (event.key === "Escape") closeSupportCodes();
            }}
          >
            <header className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <h2 id="support-codes-title" className="font-semibold">{supportCodesTarget.mode === "codes" ? "Códigos de acceso" : "Soporte de cuentas"}</h2>
                <p className="truncate text-xs text-text-3">
                  {supportCodesTarget.conversation.contact.name || "Contacto"}
                  {supportCodesTarget.conversation.contact.phone ? ` · ${formatPhone(supportCodesTarget.conversation.contact.phone)}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {supportCodesTarget.mode === "codes" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label="Minimizar y seguir en el chat; la solicitud continuará"
                    title="Minimizar y seguir en el chat; la solicitud continuará"
                    onClick={minimizeSupportCodes}
                  >
                    <ChevronDown className="h-4 w-4 sm:mr-1" aria-hidden />
                    <span className="hidden sm:inline">Seguir en el chat</span>
                  </Button>
                )}
                <Button type="button" size="icon" variant="ghost" aria-label="Cerrar soporte" disabled={supportCodeBusy} onClick={closeSupportCodes}>
                  <X className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </header>
            {supportCodeCloseAt !== null && (
              <div className="shrink-0 border-b border-success-soft bg-success-tint px-4 py-2 sm:px-5" role="status" aria-live="polite">
                <p className="mb-1.5 text-xs text-success-text">Código enviado. Este panel se cerrará en 5 segundos.</p>
                <div className="h-1.5 overflow-hidden rounded-full bg-success-soft" aria-hidden="true">
                  <div key={supportCodeCloseAt} className="support-code-close-progress h-full rounded-full bg-success-text" />
                </div>
              </div>
            )}
            <div className="min-h-0 overflow-y-auto p-3 sm:p-5">
              {supportCodesTarget.mode === "codes" ? <StreamingBoxCodesClient
                key={supportCodesTarget.conversation.id}
                embedded
                initialSubscriptionId={supportCodesTarget.subscriptionId}
                conversationId={supportCodesTarget.conversation.id}
                onRequestBusyChange={setSupportCodeBusy}
                onCodeSent={() => {
                  const conversationId = supportCodesTarget.conversation.id;
                  void refetchMessages(conversationId);
                  void refetchConversations();
                  setSupportCodeCloseAt(Date.now() + 5000);
                }}
              /> : <StreamingBoxSupportClient
                key={`support-${supportCodesTarget.conversation.id}`}
                embedded
                initialSubscriptionId={supportCodesTarget.subscriptionId}
                conversationId={supportCodesTarget.conversation.id}
                contactName={supportCodesTarget.conversation.contact.name || "este chat"}
                onDelivered={() => {
                  void refetchMessages(supportCodesTarget.conversation.id);
                  void refetchConversations();
                }}
              />}
            </div>
          </section>
        </div>
        {supportCodesMinimized && (
          <div role="status" aria-live="polite" className="fixed right-3 top-20 z-[111] flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-xl border border-border-strong bg-popover p-2 shadow-pop sm:right-5 sm:max-w-sm">
            <div className="min-w-0 flex-1 px-1">
              <p className="truncate text-sm font-semibold">
                {supportCodeBusy ? "Solicitando y enviando código…" : supportCodeCloseAt !== null ? "Código enviado al chat" : "Solicitud lista para revisar"}
              </p>
              <p className="truncate text-xs text-text-3">{supportCodesTarget.conversation.contact.name || "Contacto"} · puedes seguir usando esta conversación</p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setSupportCodesMinimized(false)}>
              <ChevronUp className="mr-1 h-4 w-4" aria-hidden /> Volver
            </Button>
            <Button type="button" size="icon" variant="ghost" aria-label="Cerrar panel de códigos" disabled={supportCodeBusy} onClick={closeSupportCodes}>
              <X className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        )}
        </>
      )}
    </div>
  );
}
