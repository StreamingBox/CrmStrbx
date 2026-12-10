"use client";
import { hasVisibleMessageContent } from "@/lib/whatsapp-history";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  AlertTriangle,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  FileText,
  LoaderCircle,
  MapPin,
  MessageSquareReply,
  MoreHorizontal,
  Paperclip,
  PencilLine,
  SmilePlus,
  Smartphone,
  Sticker,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import type { MessageDto, MessageMediaDto } from "@/lib/types";
import {
  WHATSAPP_REACTION_OPTIONS,
  type WhatsappMessageReactionDto,
} from "@/lib/whatsapp-reactions";
import { cn } from "@/lib/utils";
import {
  canDeleteWhatsappWebMessageForEveryone,
  canEditWhatsappWebMessage,
} from "@/lib/whatsapp-message-actions";
import { formatBytes, mediaLabel } from "./helpers";
import { WhatsAppText } from "./whatsapp-text";
import { chatThemeVariables, type ChatThemeId } from "@/lib/chat-appearance";
import type { CSSProperties } from "react";

const reactionOptions = Array.isArray(WHATSAPP_REACTION_OPTIONS)
  ? WHATSAPP_REACTION_OPTIONS
  : [];

function StatusTicks({ status }: { status: MessageDto["status"] }) {
  const cls = "h-[13px] w-[13px]";
  if (status === "pending") return <Clock3 className={cn(cls, "text-text-4")} strokeWidth={1.7} />;
  if (status === "sent") return <Check className={cn(cls, "text-text-4")} strokeWidth={1.7} />;
  if (status === "delivered")
    return <CheckCheck className={cn(cls, "text-text-4")} strokeWidth={1.7} />;
  if (status === "read")
    return <CheckCheck className={cn(cls, "text-[#53bdeb]")} strokeWidth={1.7} />;
  return <AlertTriangle className={cn(cls, "text-destructive")} strokeWidth={1.7} />;
}

type LocationPayload = {
  latitude?: number;
  longitude?: number;
  name?: string;
  address?: string;
};

type ContactPayload = {
  name?: { formatted_name?: string; first_name?: string } | string;
  phones?: { phone?: string }[];
  phone?: string;
};

type ImagePreviewImage = { assetId: string; src: string; alt: string };
type ImagePreview = { images: ImagePreviewImage[]; index: number };

function AudioPlayer({ src }: { src: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [speed, setSpeed] = useState(1);
  function changeSpeed() {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    if (audio.current) audio.current.playbackRate = next;
    setSpeed(next);
  }
  return (
    <span className="flex max-w-full items-center gap-2">
      <audio ref={audio} controls preload="metadata" src={src}
        aria-label="Reproducir audio" className="min-w-0 max-w-[min(280px,60vw)]" />
      <button type="button" onClick={changeSpeed}
        aria-label={`Velocidad de reproducción: ${String(speed).replace(".", ",")} veces. Cambiar velocidad`}
        title="Cambiar velocidad de reproducción"
        className="min-h-10 min-w-10 shrink-0 rounded-full bg-chip px-2 text-xs font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {speed}×
      </button>
    </span>
  );
}

/** 008 — Previsualización del adjunto de un mensaje, por tipo. */
function MediaBlock({ media, onImageOpen }: {
  media: MessageMediaDto;
  onImageOpen: (assetId: string, src: string, alt: string) => void;
}) {
  const [retrying, setRetrying] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [retryError, setRetryError] = useState(false);
  const [revision, setRevision] = useState(0);
  const src = `/api/media/${media.assetId}${revision ? `?retry=${revision}` : ""}`;

  if (media.kind === "location") {
    const loc = (media.payload ?? {}) as LocationPayload;
    const coords =
      typeof loc.latitude === "number" && typeof loc.longitude === "number"
        ? `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`
        : null;
    return (
      <span className="flex items-start gap-1.5">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={1.7} />
        <span className="min-w-0">
          <span className="block font-medium">{loc.name ?? "Ubicación"}</span>
          {loc.address && (
            <span className="block text-[12.5px] text-text-3">{loc.address}</span>
          )}
          {coords && (
            <a
              className="text-[12.5px] text-brand-ink underline-offset-2 hover:underline"
              href={`https://maps.google.com/?q=${loc.latitude},${loc.longitude}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              {coords} — abrir mapa
            </a>
          )}
        </span>
      </span>
    );
  }

  if (media.kind === "contacts") {
    const list = Array.isArray(media.payload)
      ? (media.payload as ContactPayload[])
      : [];
    return (
      <span className="flex flex-col gap-1">
        {list.length ? (
          list.map((c, i) => {
            const name =
              typeof c.name === "string"
                ? c.name
                : c.name?.formatted_name ?? c.name?.first_name ?? "Contacto";
            const phone = c.phones?.[0]?.phone ?? c.phone ?? null;
            return (
              <span key={i} className="flex items-center gap-1.5">
                <UserRound className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.7} />
                <span>
                  <span className="block font-medium">{name}</span>
                  {phone && (
                    <span className="block text-[12.5px] text-text-3">{phone}</span>
                  )}
                </span>
              </span>
            );
          })
        ) : (
          <span className="text-text-3">Contacto compartido</span>
        )}
      </span>
    );
  }

  if ((media.fetchStatus !== "available" && !recovered) || imageError) {
    const permanentlyUnavailable = media.fetchStatus === "failed" && Boolean(media.fetchError);
    return (
      <span className="inline-flex max-w-56 flex-wrap items-center gap-1.5 text-text-3">
        {media.kind === "sticker" ? <Sticker className="h-6 w-6" /> : <Paperclip className="h-3.5 w-3.5" strokeWidth={1.7} />}
        {mediaLabel(media.kind)}
        {media.fetchStatus === "failed" || imageError
          ? ` — ${media.fetchError ?? "contenido no disponible"}`
          : " — descargando…"}
        {!permanentlyUnavailable && <button type="button" disabled={retrying} className="text-xs underline disabled:opacity-50"
          onClick={() => {
            setRetrying(true); setRetryError(false);
            void fetch(`/api/media/${media.assetId}`, { cache: "no-store" }).then(async (response) => {
              if (!response.ok) throw new Error("No disponible");
              await response.arrayBuffer();
              setRecovered(true); setImageError(false); setRevision(Date.now());
            }).catch(() => setRetryError(true)).finally(() => setRetrying(false));
          }}>{retrying ? "Recuperando…" : "Reintentar descarga"}</button>}
        {retryError && <span role="alert" className="text-xs text-danger-text">WhatsApp todavía no entregó el archivo.</span>}
      </span>
    );
  }

  if (media.kind === "image" || media.kind === "sticker") {
    const alt = media.caption ?? mediaLabel(media.kind);
    return (
      <button
        type="button"
        onClick={() => onImageOpen(media.assetId, src, alt)}
        aria-label={media.kind === "sticker" ? "Ampliar sticker" : "Ampliar imagen"}
        title={media.kind === "sticker" ? "Ver sticker" : "Ver imagen"}
        className={cn("block max-w-full cursor-zoom-in overflow-hidden rounded-2xl p-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", media.kind === "sticker" ? "h-36 w-36" : "w-fit")}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className={cn("block object-contain", media.kind === "sticker" ? "h-full w-full" : "max-h-80 w-auto max-w-[min(420px,72vw)]")}
          loading="lazy"
          onError={() => setImageError(true)}
        />
      </button>
    );
  }
  if (media.kind === "video") {
    return (
      <video controls preload="metadata" className="max-h-80 w-[420px] max-w-full rounded-2xl object-contain">
        <source src={src} type={media.mimeType ?? undefined} />
      </video>
    );
  }
  if (media.kind === "audio") {
    return <AudioPlayer src={src} />;
  }
  // document
  return (
    <a
      className="flex max-w-full items-center gap-3 rounded-2xl bg-background/70 px-3 py-2.5 transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      href={src}
      download={media.fileName ?? undefined}
      target="_blank"
      rel="noreferrer noopener"
    >
      <FileText className="h-6 w-6 shrink-0 text-brand" strokeWidth={1.5} />
      <span className="min-w-0">
        <span className="block truncate font-medium">
          {media.fileName ?? "Documento"}
        </span>
        {media.fileSize != null && (
          <span className="block text-[12px] text-text-3">
            {formatBytes(media.fileSize)}
          </span>
        )}
      </span>
    </a>
  );
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Hoy";
  if (d.toDateString() === yesterday.toDateString()) return "Ayer";
  return d.toLocaleDateString("es-MX", { day: "numeric", month: "long" });
}

function bubbleTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function MessageThread({ conversationId, messages, loading = false, loadError = false, onRetry, reactionsEnabled = false, isGroup = false, onReply, onEdit, onDelete, hasMore = false, loadingOlder = false, earlierError = false, onLoadEarlier, hasNewer = false, loadingNewer = false, onLoadLater, focusMessageId, onFocusMessageHandled, onLoadQuoted, chatTheme = "classic", wallpaperUrl = null }: {
  conversationId: string;
  messages: MessageDto[];
  loading?: boolean;
  loadError?: boolean;
  onRetry?: () => void;
  reactionsEnabled?: boolean;
  isGroup?: boolean;
  onReply?: (message: MessageDto) => void;
  onEdit?: (message: MessageDto) => void;
  onDelete?: (message: MessageDto) => Promise<string | null>;
  hasMore?: boolean;
  loadingOlder?: boolean;
  earlierError?: boolean;
  onLoadEarlier?: () => void;
  hasNewer?: boolean;
  loadingNewer?: boolean;
  onLoadLater?: () => void;
  focusMessageId?: string | null;
  onFocusMessageHandled?: (messageId: string) => void;
  onLoadQuoted?: () => Promise<void>;
  chatTheme?: ChatThemeId;
  wallpaperUrl?: string | null;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const followingRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const focusedMessageHandledRef = useRef<string | null>(null);
  const [reactionMessageId, setReactionMessageId] = useState<string | null>(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [reactionQuery, setReactionQuery] = useState("");
  const [reactionLoading, setReactionLoading] = useState(false);
  const [reactionBusy, setReactionBusy] = useState(false);
  const [reactionError, setReactionError] = useState<string | null>(null);
  const [deleteConfirmMessageId, setDeleteConfirmMessageId] = useState<string | null>(null);
  const [deleteBusyMessageId, setDeleteBusyMessageId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<ImagePreview | null>(null);
  const imageCloseButtonRef = useRef<HTMLButtonElement>(null);
  const [actionMessageId, setActionMessageId] = useState<string | null>(null);
  const [messageMenuId, setMessageMenuId] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const [reactionsByMessage, setReactionsByMessage] = useState<Record<string, WhatsappMessageReactionDto[]>>({});
  const reactionLoadStateRef = useRef({
    conversationId,
    loaded: new Set<string>(),
    pending: new Set<string>(),
  });
  const visibleMessages = useMemo(
    () => messages.filter((m) => m.conversationId === conversationId && hasVisibleMessageContent(m)),
    [messages, conversationId]
  );
  const imagePreviewOpen = imagePreview !== null;
  const imagePreviewCurrent = imagePreview?.images[imagePreview.index] ?? null;
  const lastMessageId = visibleMessages[visibleMessages.length - 1]?.id;
  const firstMessageId = visibleMessages[0]?.id;
  const olderAnchorRef = useRef<{ offset: number; firstId?: string } | null>(null);

  const openImagePreview = (assetId: string, src: string, alt: string) => {
    const images = visibleMessages.flatMap((message) => {
      const media = message.media;
      return media?.kind === "image" && media.fetchStatus === "available"
        ? [{ assetId: media.assetId, src: `/api/media/${media.assetId}`, alt: media.caption ?? "Imagen" }]
        : [];
    });
    const index = images.findIndex((image) => image.assetId === assetId);
    setImagePreview(index >= 0 ? { images, index } : { images: [{ assetId, src, alt }], index: 0 });
  };

  const moveImagePreview = useCallback((direction: -1 | 1) => {
    setImagePreview((current) => {
      if (!current) return null;
      const index = Math.max(0, Math.min(current.images.length - 1, current.index + direction));
      return index === current.index ? current : { ...current, index };
    });
  }, []);

  useEffect(() => {
    if (!actionMessageId) return;
    const dismissActionsOutsideMessage = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const message = target.closest<HTMLElement>("[data-message-id]");
      if (message?.dataset.messageId === actionMessageId) return;
      setActionMessageId(null);
      setMessageMenuId(null);
      setReactionMessageId(null);
      setDeleteConfirmMessageId(null);
      setDeleteError(null);
    };
    document.addEventListener("pointerdown", dismissActionsOutsideMessage, true);
    return () => document.removeEventListener("pointerdown", dismissActionsOutsideMessage, true);
  }, [actionMessageId]);

  useEffect(() => {
    if (!imagePreviewOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setImagePreview(null);
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        event.stopPropagation();
        moveImagePreview(event.key === "ArrowLeft" ? -1 : 1);
      }
    };
    document.addEventListener("keydown", closeOnEscape, true);
    imageCloseButtonRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape, true);
      previousFocus?.focus();
    };
  }, [imagePreviewOpen, moveImagePreview]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const scrollToMessage = useCallback(async (messageId: string) => {
    const findTarget = () => Array.from(scrollRef.current?.querySelectorAll<HTMLElement>("[data-message-id]") ?? [])
      .find((node) => node.dataset.messageId === messageId);
    if (!findTarget() && onLoadQuoted) {
      await onLoadQuoted();
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    }
    const nodes = scrollRef.current?.querySelectorAll<HTMLElement>("[data-message-id]");
    const target = nodes ? Array.from(nodes).find((node) => node.dataset.messageId === messageId) : null;
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.add("rounded-xl", "ring-2", "ring-brand");
    window.setTimeout(() => target.classList.remove("ring-2", "ring-brand"), 1600);
  }, [onLoadQuoted]);

  useEffect(() => {
    if (!focusMessageId) {
      focusedMessageHandledRef.current = null;
      return;
    }
    if (focusedMessageHandledRef.current === focusMessageId) return;
    const target = Array.from(scrollRef.current?.querySelectorAll<HTMLElement>("[data-message-id]") ?? [])
      .find((node) => node.dataset.messageId === focusMessageId);
    if (!target) return;
    focusedMessageHandledRef.current = focusMessageId;
    followingRef.current = false;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.add("rounded-xl", "ring-2", "ring-brand");
    window.setTimeout(() => target.classList.remove("ring-2", "ring-brand"), 2200);
    onFocusMessageHandled?.(focusMessageId);
  }, [focusMessageId, messages, onFocusMessageHandled]);

  useEffect(() => {
    let loadState = reactionLoadStateRef.current;
    if (loadState.conversationId !== conversationId) {
      loadState = { conversationId, loaded: new Set(), pending: new Set() };
      reactionLoadStateRef.current = loadState;
      setReactionsByMessage({});
    }
    if (!reactionsEnabled) return;

    const messageIds = visibleMessages
      .filter((message) => message.type !== "revoked" && message.status !== "pending" && message.status !== "failed")
      .map((message) => message.id)
      .filter((messageId) => !loadState.loaded.has(messageId) && !loadState.pending.has(messageId));
    if (messageIds.length === 0) return;
    for (const messageId of messageIds) loadState.pending.add(messageId);

    const controller = new AbortController();
    const loadReactions = async () => {
      for (let offset = 0; offset < messageIds.length; offset += 80) {
        const batch = messageIds.slice(offset, offset + 80);
        const params = new URLSearchParams();
        for (const messageId of batch) params.append("messageId", messageId);
        try {
          const response = await fetch(
            `/api/conversations/${encodeURIComponent(conversationId)}/messages/reactions?${params}`,
            { signal: controller.signal, cache: "no-store" }
          );
          const body = await response.json().catch(() => null) as
            | { reactionsByMessage?: Record<string, WhatsappMessageReactionDto[]>; error?: { message?: string } }
            | null;
          if (!response.ok) throw new Error(body?.error?.message ?? "No se pudieron cargar las reacciones");
          if (controller.signal.aborted) return;

          const received = body?.reactionsByMessage ?? {};
          setReactionsByMessage((current) => {
            const next = { ...current };
            for (const messageId of batch) {
              next[messageId] = Array.isArray(received[messageId]) ? received[messageId]! : [];
            }
            return next;
          });
          for (const messageId of batch) {
            loadState.pending.delete(messageId);
            loadState.loaded.add(messageId);
          }
        } catch {
          for (const messageId of batch) loadState.pending.delete(messageId);
          if (controller.signal.aborted) return;
          // Las reacciones son complementarias; el hilo sigue disponible si WhatsApp tarda.
        }
      }
    };
    void loadReactions();

    return () => {
      controller.abort();
      for (const messageId of messageIds) loadState.pending.delete(messageId);
    };
  }, [conversationId, visibleMessages, reactionsEnabled]);

  useEffect(() => {
    if (!reactionMessageId || !reactionsEnabled) return;
    const controller = new AbortController();
    setReactionLoading(true);
    setReactionError(null);
    void fetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(reactionMessageId)}/reactions`, {
      signal: controller.signal,
      cache: "no-store",
    }).then(async (response) => {
      const body = await response.json().catch(() => null) as
        | { reactions?: WhatsappMessageReactionDto[]; error?: { message?: string } }
        | null;
      if (!response.ok) throw new Error(body?.error?.message ?? "No se pudieron cargar las reacciones");
      setReactionsByMessage((current) => ({
        ...current,
        [reactionMessageId]: Array.isArray(body?.reactions) ? body.reactions : [],
      }));
    }).catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "AbortError") return;
      // Leer reacciones ajenas es complementario: el selector y el envío no
      // deben quedar bloqueados si WhatsApp tarda o devuelve un error.
    }).finally(() => {
      if (!controller.signal.aborted) setReactionLoading(false);
    });
    return () => controller.abort();
  }, [conversationId, reactionMessageId, reactionsEnabled]);

  const submitReaction = useCallback(async (
    messageId: string,
    emoji: string,
    remove = false
  ) => {
    setReactionBusy(true);
    setReactionError(null);
    try {
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/reactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emoji: remove ? "" : emoji }),
      });
      const body = await response.json().catch(() => null) as
        | { error?: { message?: string } }
        | null;
      if (!response.ok) throw new Error(body?.error?.message ?? "No se pudo enviar la reacción");
      setReactionsByMessage((current) => {
        const next = [...(current[messageId] ?? [])];
        const ownIndex = next.findIndex((reaction) => reaction.hasReactionByMe);
        if (ownIndex >= 0) {
          const previous = next[ownIndex]!;
          if (previous.count <= 1) next.splice(ownIndex, 1);
          else next[ownIndex] = { ...previous, count: previous.count - 1, hasReactionByMe: false };
        }
        if (!remove) {
          const sameEmojiIndex = next.findIndex((reaction) => reaction.emoji === emoji);
          if (sameEmojiIndex >= 0) {
            const sameEmoji = next[sameEmojiIndex]!;
            next[sameEmojiIndex] = { ...sameEmoji, count: sameEmoji.count + 1, hasReactionByMe: true };
          } else {
            next.push({ emoji, count: 1, hasReactionByMe: true });
          }
        }
        return { ...current, [messageId]: next };
      });
      setReactionMessageId(null);
      setReactionQuery("");
    } catch (error) {
      setReactionError(error instanceof Error ? error.message : "No se pudo enviar la reacción");
    } finally {
      setReactionBusy(false);
    }
  }, [conversationId]);

  const scrollToLatest = useCallback(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
      lastScrollTopRef.current = el.scrollTop;
      followingRef.current = true;
      setShowScrollToBottom(false);
    }
  }, []);

  const updateScrollToBottomVisibility = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 80;
    followingRef.current = atBottom;
    setShowScrollToBottom(!atBottom);
  }, []);

  useLayoutEffect(() => {
    const anchor = olderAnchorRef.current;
    const viewport = scrollRef.current;
    if (anchor && viewport) {
      if (firstMessageId !== anchor.firstId) {
        const item = Array.from(viewport.querySelectorAll<HTMLElement>("[data-message-id]"))
          .find((node) => node.dataset.messageId === anchor.firstId);
        if (item) viewport.scrollTop += item.getBoundingClientRect().top - viewport.getBoundingClientRect().top - anchor.offset;
        lastScrollTopRef.current = viewport.scrollTop;
        olderAnchorRef.current = null;
        updateScrollToBottomVisibility();
      } else if (!loadingOlder) olderAnchorRef.current = null;
      return;
    }
    if (followingRef.current) scrollToLatest();
    else updateScrollToBottomVisibility();
  }, [messages.length, firstMessageId, lastMessageId, loadingOlder, scrollToLatest, updateScrollToBottomVisibility]);

  useEffect(() => {
    const content = contentRef.current;
    if (!content || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      if (followingRef.current) scrollToLatest();
      else updateScrollToBottomVisibility();
    });
    observer.observe(content);
    if (scrollRef.current) observer.observe(scrollRef.current);
    return () => observer.disconnect();
  }, [scrollToLatest, updateScrollToBottomVisibility]);

  return (
    <>
    <div className="relative flex min-h-0 min-w-0 flex-1">
    <div
      ref={scrollRef}
      aria-label="Mensajes de la conversación"
      aria-busy={loading}
      data-conversation-id={conversationId}
      data-custom-wallpaper={wallpaperUrl ? "true" : undefined}
      style={{
        ...chatThemeVariables(chatTheme),
        ...(wallpaperUrl ? { "--custom-chat-wallpaper": `url(${JSON.stringify(wallpaperUrl)})` } : {}),
      } as CSSProperties}
      tabIndex={0}
      onScroll={(event) => {
        const el = event.currentTarget;
        const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 80;
        followingRef.current = atBottom;
        setShowScrollToBottom(!atBottom);
        lastScrollTopRef.current = el.scrollTop;
      }}
      className="thread-bg conversation-viewport min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-5 sm:px-[6%]"
    >
      <div ref={contentRef} className="flow-root min-h-full space-y-[3px]">
        {hasMore && <div className="mb-3 text-center">
          <button type="button" disabled={loadingOlder} className="rounded-full border bg-background px-4 py-2 text-xs text-text-2 disabled:opacity-50"
            onClick={() => {
              const viewport = scrollRef.current;
              const item = viewport?.querySelector<HTMLElement>("[data-message-id]");
              if (viewport && item) olderAnchorRef.current = {
                offset: item.getBoundingClientRect().top - viewport.getBoundingClientRect().top, firstId: firstMessageId,
              };
              followingRef.current = false;
              onLoadEarlier?.();
            }}>
            {loadingOlder ? "Cargando anteriores…" : "Cargar mensajes anteriores"}
          </button>
          {earlierError && <p role="alert" className="mt-1 text-xs text-danger-text">No se pudieron cargar. Puedes reintentar.</p>}
        </div>}
        {loading && <p role="status" className="py-4 text-center text-sm text-text-3">Cargando mensajes…</p>}
        {loadError && <div role="alert" className="py-4 text-center text-sm text-danger-text">
          No se pudieron cargar los mensajes. <button className="underline" onClick={onRetry}>Reintentar</button>
        </div>}
        {!loading && !loadError && visibleMessages.length === 0 && messages.some((m) => m.conversationId === conversationId) && (
          <p role="status" className="px-4 py-6 text-center text-sm text-text-3">
            Los mensajes guardados no tienen contenido disponible. Pulsa «Actualizar chat» para recuperarlo de WhatsApp.
          </p>
        )}
        {visibleMessages.map((m, i) => {
        const prev = visibleMessages[i - 1];
        const newDay =
          !prev ||
          new Date(prev.createdAt).toDateString() !==
            new Date(m.createdAt).toDateString();
        const grouped =
          !newDay && prev !== undefined && prev.direction === m.direction;
        const out = m.direction === "out";
        const canEdit = canEditWhatsappWebMessage(m, clock);
        const canDelete = canDeleteWhatsappWebMessageForEveryone(m, clock, isGroup);
        const hasQuote = Boolean(m.replyToMessageId || m.replyToText || m.replyToSenderName || m.replyToType);

        return (
          <div key={m.id} data-message-id={m.id}>
            {newDay && (
              <div className="my-3 flex justify-center">
                <span className="kicker rounded-full border border-border-strong bg-background px-3 py-1 text-text-2 shadow-sm">
                  {dayLabel(m.createdAt)}
                </span>
              </div>
            )}
            <div
              className={cn(
                "group/message relative flex flex-col",
                out ? "items-end" : "items-start",
                grouped ? "mt-[3px]" : "mt-2.5"
              )}
            >
              <div className={cn("flex w-full", out ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    // En el teléfono la burbuja necesita casi todo el renglón:
                    // con 64% cada mensaje se parte en tres líneas.
                    // Burbujas del mockup de la landing: el cliente entra en
                    // azul suave; la salida usa el acento de marca.
                    "relative max-w-[90%] rounded-[18px] border px-3.5 pb-2 pt-2.5 text-[14px] leading-[1.5] shadow-sm sm:max-w-[70%]",
                    m.media?.kind === "sticker" ? "border-transparent bg-transparent shadow-none" : out
                      ? "border-bubble-out-border bg-bubble-out text-bubble-out-text"
                      : "border-bubble-in-border bg-bubble-in text-bubble-in-text",
                    !grouped && (out ? "rounded-tr-[5px]" : "rounded-tl-[5px]")
                  )}
                >
                {!out && m.senderName && (
                  <span className="mb-1 block text-[11px] font-semibold text-info-text">
                    {m.senderName}
                  </span>
                )}
                {hasQuote && (
                  <div className="mb-1.5 rounded-lg border-l-[3px] border-brand/70 bg-black/5 px-2 py-1 text-left text-[11.5px]">
                    <span className="block truncate font-semibold text-brand-ink">
                      {m.replyToSenderName ?? "Mensaje citado"}
                    </span>
                    <span className="block truncate text-text-2">
                      {m.replyToText || mediaLabel(m.replyToType ?? "text")}
                    </span>
                    {m.replyToMessageId && (
                      <button
                        type="button"
                        onClick={() => scrollToMessage(m.replyToMessageId!)}
                        className="mt-0.5 text-[10px] font-medium text-brand-ink underline-offset-2 hover:underline"
                      >
                        Ver mensaje original
                      </button>
                    )}
                  </div>
                )}
                {m.type === "revoked" ? (
                  <span className="italic text-text-3">
                    {m.text ?? "Este mensaje fue eliminado para todos."}
                  </span>
                ) : m.media ? (
                  <span className="block">
                    <MediaBlock
                      media={m.media}
                      onImageOpen={openImagePreview}
                    />
                    {m.media.kind !== "sticker" && m.media.caption && (
                      <span className="mt-1 block whitespace-pre-wrap break-words">
                        <WhatsAppText text={m.media.caption} />
                      </span>
                    )}
                  </span>
                ) : m.type === "text" || m.type === "template" ? (
                  <span className="whitespace-pre-wrap break-words">
                    {m.text && <WhatsAppText text={m.text} />}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-text-3">
                    <Paperclip className="h-3.5 w-3.5" strokeWidth={1.7} />
                    {mediaLabel(m.type)}
                    {m.text ? <> — <WhatsAppText text={m.text} /></> : ""}
                  </span>
                )}
                <span className="float-right ml-2 mt-1 flex items-center gap-1">
                  {m.aiGenerated && (
                    <span
                      className="inline-flex items-center gap-0.5 text-[10px] font-medium text-brand-ink"
                      title={m.origin === "template" ? "Respuesta automática con texto guardado" : "Respuesta generada por IA"}
                    >
                      <Sparkles className="h-3 w-3" strokeWidth={1.7} /> {m.origin === "template" ? "Auto" : "IA"}
                    </span>
                  )}
                  {m.origin === "manual" && (
                    <span
                      className="inline-flex items-center gap-0.5 text-[10px] font-medium text-text-3"
                      title="Enviado a mano desde la app de WhatsApp Business"
                    >
                      <Smartphone className="h-3 w-3" strokeWidth={1.7} /> Celular
                    </span>
                  )}
                  <span className="font-mono text-[10px] tracking-[0.04em] text-text-3">
                    {bubbleTime(m.createdAt)}
                  </span>
                  {m.editedAt && <span className="text-[10px] italic text-text-3">editado</span>}
                  {out && <StatusTicks status={m.status} />}
                </span>
                {out && m.status === "failed" && (
                  // El triángulo solo decía "algo falló". El motivo lo manda
                  // Meta y lo guardábamos sin enseñarlo nunca.
                  <p className="mt-1.5 flex items-start gap-1.5 rounded-md border border-danger-soft bg-danger-tint px-2 py-1.5 text-[11.5px] leading-snug text-danger-text">
                    <AlertTriangle
                      className="mt-[1px] h-3.5 w-3.5 shrink-0"
                      strokeWidth={1.8}
                    />
                    <span>
                      <span className="font-semibold">No se entregó.</span>{" "}
                      {m.error ?? "Meta no informó el motivo."}
                    </span>
                  </p>
                )}
                {reactionsEnabled && m.type !== "revoked" && m.status !== "pending" && m.status !== "failed" && (
                  <button
                    type="button"
                    aria-label="Más acciones del mensaje"
                    aria-expanded={messageMenuId === m.id}
                    aria-controls={messageMenuId === m.id ? `message-actions-${m.id}` : undefined}
                    title="Más acciones"
                    onClick={() => {
                      const opening = messageMenuId !== m.id;
                      setActionMessageId(opening ? m.id : null);
                      setMessageMenuId(opening ? m.id : null);
                      setReactionMessageId(null);
                      setDeleteConfirmMessageId(null);
                      setDeleteError(null);
                    }}
                    className={cn(
                      "absolute top-1/2 z-30 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-border-strong bg-popover text-popover-foreground shadow-md transition-opacity hover:bg-accent focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      out ? "-left-9" : "-right-9",
                      actionMessageId === m.id
                        ? "pointer-events-auto opacity-100"
                        : "pointer-events-none opacity-0 group-hover/message:pointer-events-auto group-hover/message:opacity-100 group-focus-within/message:pointer-events-auto group-focus-within/message:opacity-100 max-sm:pointer-events-auto max-sm:opacity-100"
                    )}
                  >
                    <MoreHorizontal className="h-4 w-4" strokeWidth={2} />
                  </button>
                )}
                </div>
              </div>
              {reactionsEnabled && m.type !== "revoked" && m.status !== "pending" && m.status !== "failed" && (
                <>
                  {messageMenuId === m.id && (
                    <div
                      id={`message-actions-${m.id}`}
                      role="group"
                      aria-label="Más acciones del mensaje"
                      className={cn(
                        "absolute top-9 z-40 w-52 rounded-xl border border-border-strong bg-popover p-1.5 text-popover-foreground shadow-xl",
                        out ? "right-2" : "left-2",
                      )}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") setMessageMenuId(null);
                      }}
                    >
                      <button type="button" onClick={() => {
                        setMessageMenuId(null);
                        setActionMessageId(null);
                        onReply?.(m);
                      }} className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <MessageSquareReply className="h-4 w-4" strokeWidth={1.8} /> Responder
                      </button>
                      <button type="button" onClick={() => {
                        setMessageMenuId(null);
                        setReactionError(null);
                        setReactionQuery("");
                        setActionMessageId(m.id);
                        setReactionMessageId(m.id);
                      }} className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <SmilePlus className="h-4 w-4" strokeWidth={1.8} /> Más reacciones…
                      </button>
                      {m.media?.fetchStatus === "available" && (
                        <a
                          href={`/api/media/${encodeURIComponent(m.media.assetId)}`}
                          download={m.media.fileName ?? `mensaje-${m.id}`}
                          onClick={() => { setMessageMenuId(null); setActionMessageId(null); }}
                          className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Download className="h-4 w-4" strokeWidth={1.8} /> Descargar
                        </a>
                      )}
                      {canEdit && (
                        <button type="button" onClick={() => {
                          setMessageMenuId(null);
                          setActionMessageId(null);
                          onEdit?.(m);
                        }} className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <PencilLine className="h-4 w-4" strokeWidth={1.8} /> Editar
                        </button>
                      )}
                      {canDelete && onDelete && (
                        <button type="button" onClick={() => {
                          setMessageMenuId(null);
                          setReactionMessageId(null);
                          setDeleteError(null);
                          setDeleteConfirmMessageId(m.id);
                          setActionMessageId(m.id);
                        }} className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm text-danger-text hover:bg-danger-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <Trash2 className="h-4 w-4" strokeWidth={1.8} /> Eliminar para todos
                        </button>
                      )}
                    </div>
                  )}
                  {reactionMessageId === m.id && (
                    <div
                      role="dialog"
                      aria-label="Reaccionar al mensaje"
                      className={cn(
                        "absolute bottom-full z-40 mb-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-border-strong bg-background p-3 shadow-xl",
                        out ? "right-0" : "left-0"
                      )}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") setReactionMessageId(null);
                      }}
                    >
                      <label className="sr-only" htmlFor={`reaction-search-${m.id}`}>Buscar emoji</label>
                      <input
                        id={`reaction-search-${m.id}`}
                        value={reactionQuery}
                        onChange={(event) => setReactionQuery(event.target.value)}
                        placeholder="Buscar reacción"
                        autoComplete="off"
                        className="mb-2 w-full rounded-full border border-border-strong bg-subtle px-3 py-2 text-sm outline-none placeholder:text-text-3 focus:border-brand"
                      />
                      <>
                          {reactionsByMessage[m.id]?.length ? (
                            <div className="mb-3 flex flex-wrap gap-1.5" aria-label="Reacciones existentes">
                              {reactionsByMessage[m.id]!.map((reaction) => (
                                <button
                                  key={reaction.emoji}
                                  type="button"
                                  title={reaction.hasReactionByMe ? "Quitar tu reacción" : "Añadir esta reacción"}
                                  aria-pressed={reaction.hasReactionByMe}
                                  disabled={reactionBusy}
                                  onClick={() => void submitReaction(m.id, reaction.emoji, reaction.hasReactionByMe)}
                                  className={cn(
                                    "rounded-full border px-2 py-1 text-sm hover:bg-accent disabled:opacity-50",
                                    reaction.hasReactionByMe ? "border-brand bg-brand/10" : "border-border-strong"
                                  )}
                                >
                                  {reaction.emoji} <span className="text-[11px] text-text-2">{reaction.count}</span>
                                </button>
                              ))}
                            </div>
                          ) : (
                            <p className="mb-2 text-[11px] font-medium text-text-3">Reacciones frecuentes</p>
                          )}
                          <div className="grid grid-cols-8 gap-1">
                            {reactionOptions
                              .filter(({ emoji, label }) => {
                                const query = reactionQuery.trim().toLocaleLowerCase();
                                return !query || emoji.includes(query) || label.toLocaleLowerCase().includes(query);
                              })
                              .map(({ emoji, label }) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  title={label}
                                  aria-label={label}
                                  disabled={reactionBusy}
                                  onClick={() => void submitReaction(
                                    m.id,
                                    emoji,
                                    Boolean(reactionsByMessage[m.id]?.some((reaction) => reaction.emoji === emoji && reaction.hasReactionByMe))
                                  )}
                                  className="rounded-lg p-1.5 text-xl leading-none transition-transform hover:scale-125 hover:bg-accent disabled:opacity-50"
                                >
                                  {emoji}
                                </button>
                              ))}
                          </div>
                          {!reactionOptions.some(({ emoji, label }) => {
                            const query = reactionQuery.trim().toLocaleLowerCase();
                            return !query || emoji.includes(query) || label.toLocaleLowerCase().includes(query);
                          }) && <p className="py-3 text-center text-xs text-text-3">No hay reacciones con ese nombre.</p>}
                          {reactionBusy && <p role="status" className="mt-2 text-center text-xs text-text-3">Enviando reacción…</p>}
                      </>
                      {reactionLoading && (
                        <p role="status" className="mt-1 text-center text-[10px] text-text-3">
                          <LoaderCircle className="mr-1 inline h-3 w-3 animate-spin" /> Actualizando reacciones…
                        </p>
                      )}
                      {reactionError && <p role="alert" className="mt-2 text-xs text-danger-text">{reactionError}</p>}
                    </div>
                  )}
                  {deleteConfirmMessageId === m.id && (
                    <div
                      role="dialog"
                      aria-label="Eliminar mensaje para todos"
                      className="absolute bottom-full right-0 z-40 mb-2 w-[min(21rem,calc(100vw-2rem))] rounded-2xl border border-border-strong bg-background p-3 shadow-xl"
                      onKeyDown={(event) => {
                        if (event.key === "Escape" && deleteBusyMessageId !== m.id) {
                          event.stopPropagation();
                          setDeleteConfirmMessageId(null);
                        }
                      }}
                    >
                      <p className="text-sm font-semibold">¿Eliminar para todos?</p>
                      <p className="mt-1 text-xs leading-relaxed text-text-2">
                        El mensaje se quitará del chat de WhatsApp y el cliente verá que fue eliminado. No se puede deshacer.
                      </p>
                      {m.media && (
                        <p className="mt-1 text-[11px] leading-relaxed text-text-3">
                          Si el cliente ya guardó la imagen o el archivo, puede conservar una copia.
                        </p>
                      )}
                      {deleteError && (
                        <p role="alert" className="mt-2 text-xs text-danger-text">{deleteError}</p>
                      )}
                      <div className="mt-3 flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={deleteBusyMessageId === m.id}
                          onClick={() => setDeleteConfirmMessageId(null)}
                          className="rounded-full border border-border-strong px-3 py-1.5 text-xs font-medium hover:bg-accent disabled:opacity-50"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={deleteBusyMessageId === m.id}
                          onClick={() => {
                            if (!onDelete) return;
                            setDeleteBusyMessageId(m.id);
                            setDeleteError(null);
                            void (async () => {
                              try {
                                const error = await onDelete(m);
                                if (error) setDeleteError(error);
                                else {
                                  setDeleteConfirmMessageId(null);
                                  setActionMessageId(null);
                                }
                              } catch (error) {
                                setDeleteError(error instanceof Error ? error.message : "No se pudo eliminar el mensaje");
                              } finally {
                                setDeleteBusyMessageId(null);
                              }
                            })();
                          }}
                          className="rounded-full bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground hover:opacity-90 disabled:opacity-50"
                        >
                          {deleteBusyMessageId === m.id ? "Eliminando…" : "Eliminar para todos"}
                        </button>
                      </div>
                    </div>
                  )}
                  {!!reactionsByMessage[m.id]?.length && (
                    <div className={cn("mt-0.5 flex max-w-[85%] flex-wrap gap-1 sm:max-w-[64%]", out ? "justify-end" : "justify-start")}>
                      {reactionsByMessage[m.id]!.map((reaction) => (
                        <button
                          key={reaction.emoji}
                          type="button"
                          aria-label={`${reaction.emoji}, ${reaction.count} reacción(es)${reaction.hasReactionByMe ? ", incluida la tuya" : ""}`}
                          aria-pressed={reaction.hasReactionByMe}
                          disabled={reactionBusy}
                          onClick={() => void submitReaction(m.id, reaction.emoji, reaction.hasReactionByMe)}
                          className={cn(
                            "rounded-full border bg-background px-1.5 py-0.5 text-xs shadow-sm hover:bg-accent",
                            reaction.hasReactionByMe ? "border-brand" : "border-border-strong"
                          )}
                        >
                          {reaction.emoji} {reaction.count > 1 && <span className="text-[10px]">{reaction.count}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        );
        })}
        {hasNewer && (
          <div className="mt-3 text-center">
            <button
              type="button"
              disabled={loadingNewer}
              className="rounded-full border bg-background px-4 py-2 text-xs text-text-2 disabled:opacity-50"
              onClick={() => {
                followingRef.current = true;
                onLoadLater?.();
              }}
            >
              {loadingNewer ? "Cargando posteriores…" : "Cargar mensajes posteriores"}
            </button>
          </div>
        )}
      </div>
    </div>
    {showScrollToBottom && (
      <button
        type="button"
        aria-label="Bajar a los mensajes más recientes"
        title="Ir al último mensaje"
        onClick={scrollToLatest}
        className="absolute bottom-4 right-4 z-30 inline-flex h-10 w-10 items-center justify-center rounded-full border border-border-strong bg-background text-foreground shadow-lg transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowDown className="h-5 w-5" strokeWidth={1.9} />
      </button>
    )}
    </div>
    {imagePreview && imagePreviewCurrent && typeof document !== "undefined" && createPortal(
      <div
        className="fixed inset-0 z-[120] flex items-center justify-center bg-black/90 p-3 sm:p-8"
        onClick={() => setImagePreview(null)}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Vista ampliada de imagen"
          className="relative flex h-full w-full items-center justify-center"
          onClick={(event) => {
            if (event.target === event.currentTarget) setImagePreview(null);
          }}
        >
          <button
            ref={imageCloseButtonRef}
            type="button"
            aria-label="Cerrar imagen"
            title="Cerrar"
            onClick={() => setImagePreview(null)}
            className="absolute right-0 top-0 z-10 rounded-full bg-black/60 p-2 text-white transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="h-6 w-6" strokeWidth={2} />
          </button>
          {imagePreview.images.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Ver imagen anterior"
                title="Imagen anterior"
                disabled={imagePreview.index === 0}
                onClick={(event) => { event.stopPropagation(); moveImagePreview(-1); }}
                className="absolute left-0 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/60 p-2.5 text-white transition-colors hover:bg-black/80 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:left-3 sm:p-3"
              >
                <ChevronLeft className="h-6 w-6" strokeWidth={2} />
              </button>
              <button
                type="button"
                aria-label="Ver imagen siguiente"
                title="Imagen siguiente"
                disabled={imagePreview.index === imagePreview.images.length - 1}
                onClick={(event) => { event.stopPropagation(); moveImagePreview(1); }}
                className="absolute right-0 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/60 p-2.5 text-white transition-colors hover:bg-black/80 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:right-3 sm:p-3"
              >
                <ChevronRight className="h-6 w-6" strokeWidth={2} />
              </button>
              <span aria-live="polite" className="absolute bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
                {imagePreview.index + 1} / {imagePreview.images.length}
              </span>
            </>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imagePreviewCurrent.src}
            alt={imagePreviewCurrent.alt}
            className="max-h-[calc(100dvh-2rem)] max-w-[min(94vw,90rem)] select-none object-contain sm:max-h-[calc(100dvh-4rem)]"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      </div>,
      document.body
    )}
    </>
  );
}
