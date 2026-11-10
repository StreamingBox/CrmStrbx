"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Archive,
  Ban,
  Bell,
  Check,
  ChevronRight,
  Clock3,
  ContactRound,
  Eye,
  EyeOff,
  ListPlus,
  MailOpen,
  MessageSquareOff,
  Pin,
  Star,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import type { ConversationDto, ConversationTagColor, ConversationTagDto } from "@/lib/types";
import { cn } from "@/lib/utils";

export type ConversationMenuAction =
  | "toggleArchive"
  | "toggleFavorite"
  | "mute8Hours"
  | "muteOneWeek"
  | "muteForever"
  | "unmute"
  | "togglePin"
  | "markUnread"
  | "toggleHidden"
  | "toggleBlock"
  | "addContact"
  | "clear";

type State = {
  whatsapp: {
    available: boolean;
    reason?: string;
    archived?: boolean;
    muted?: boolean;
    pinned?: boolean;
    blocked?: boolean;
    savedContact?: boolean;
  };
  archived: boolean;
  favorite: boolean;
  hidden: boolean;
};

type Props = {
  conversation: ConversationDto;
  x: number;
  y: number;
  canDelete: boolean;
  onClose: () => void;
  onAction: (id: string, action: ConversationMenuAction) => Promise<string | null>;
  onDelete: (conversation: ConversationDto) => void;
  onTagsChanged: () => void;
};

const ITEM =
  "flex w-full items-center gap-2.5 rounded-sm px-3 py-[9px] text-left text-[13px] text-foreground transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45";
const TAG_MARKERS = new Set(["archivado", "favoritos"]);

function errorText(payload: unknown, fallback: string) {
  if (typeof payload !== "object" || payload === null || !("error" in payload)) return fallback;
  const error = (payload as { error?: { message?: string } }).error;
  return error?.message ?? fallback;
}

export function ConversationContextMenu({
  conversation,
  x,
  y,
  canDelete,
  onClose,
  onAction,
  onDelete,
  onTagsChanged,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const clearDialogRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State | null>(null);
  const [tags, setTags] = useState<ConversationTagDto[]>([]);
  const [assignedTagIds, setAssignedTagIds] = useState<string[]>(
    conversation.tags.map((tag) => tag.id)
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [listsOpen, setListsOpen] = useState(false);
  const [muteOpen, setMuteOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newList, setNewList] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const initialTagKey = conversation.tags.map((tag) => tag.id).join("|");

  const activeTags = useMemo(
    () => tags.filter((tag) => !TAG_MARKERS.has(tag.name.trim().toLowerCase())),
    [tags]
  );
  const favorite = state?.favorite ?? conversation.tags.some((tag) => tag.name.toLowerCase() === "favoritos");
  const archived = state?.archived ?? conversation.tags.some((tag) => tag.name.toLowerCase() === "archivado");
  const hidden = state?.hidden ?? Boolean(conversation.hiddenAt);
  const whatsappUnavailable = state !== null && !state.whatsapp.available;
  const disabledTitle = state?.whatsapp.reason ?? "La sesión de WhatsApp Web no está conectada";

  useEffect(() => {
    const closeOnPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !clearDialogRef.current?.contains(target)
      ) onClose();
    };
    const closeOnKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", closeOnPointer, true);
    document.addEventListener("keydown", closeOnKey);
    return () => {
      document.removeEventListener("pointerdown", closeOnPointer, true);
      document.removeEventListener("keydown", closeOnKey);
    };
  }, [onClose]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setState(null);
    void fetch(`/api/conversations/${conversation.id}/actions`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(errorText(payload, "No se pudo consultar el chat"));
        return payload as State;
      })
      .then((menuState) => {
        if (!controller.signal.aborted) setState(menuState);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "No se pudo consultar WhatsApp Web");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    void fetch("/api/conversation-tags", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => null) as { tags?: ConversationTagDto[] } | null;
        if (!response.ok || !Array.isArray(payload?.tags)) return [];
        return payload.tags;
      })
      .then((availableTags) => {
        if (!controller.signal.aborted) setTags(availableTags);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [conversation.id]);

  useEffect(() => {
    setAssignedTagIds(initialTagKey ? initialTagKey.split("|") : []);
  }, [conversation.id, initialTagKey]);

  async function run(action: ConversationMenuAction) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await onAction(conversation.id, action);
    if (result) {
      setError(result);
      setBusy(false);
      return;
    }
    if (action === "toggleArchive") {
      setState((current) => current ? {
        ...current,
        archived: !current.archived,
        whatsapp: { ...current.whatsapp, archived: !current.whatsapp.archived },
      } : current);
      onClose();
    } else if (action === "toggleFavorite") {
      setState((current) => current ? { ...current, favorite: !current.favorite } : current);
    } else if (action === "toggleHidden") {
      setState((current) => current ? { ...current, hidden: !current.hidden } : current);
      onClose();
    } else if (action === "togglePin") {
      setState((current) => current ? {
        ...current,
        whatsapp: { ...current.whatsapp, pinned: !current.whatsapp.pinned },
      } : current);
    } else if (action === "toggleBlock") {
      setState((current) => current ? {
        ...current,
        whatsapp: { ...current.whatsapp, blocked: !current.whatsapp.blocked },
      } : current);
    } else if (action.startsWith("mute")) {
      setState((current) => current ? { ...current, whatsapp: { ...current.whatsapp, muted: true } } : current);
    } else if (action === "unmute") {
      setState((current) => current ? { ...current, whatsapp: { ...current.whatsapp, muted: false } } : current);
    } else if (action === "addContact") {
      setState((current) => current ? { ...current, whatsapp: { ...current.whatsapp, savedContact: true } } : current);
    } else if (action === "clear") {
      setConfirmClear(false);
      setNotice("Se limpió el historial del chat en WhatsApp Web y en el CRM.");
    } else if (action === "markUnread") {
      setNotice("Chat marcado como no leído.");
    }
    setBusy(false);
  }

  async function toggleListTag(tagId: string) {
    const next = assignedTagIds.includes(tagId)
      ? assignedTagIds.filter((id) => id !== tagId)
      : [...assignedTagIds, tagId];
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/conversations/${conversation.id}/tags`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tagIds: next }),
    }).catch(() => null);
    if (!response?.ok) {
      const payload = await response?.json().catch(() => null);
      setError(errorText(payload, "No se pudo actualizar la lista"));
    } else {
      setAssignedTagIds(next);
      onTagsChanged();
      setNotice("Listas del CRM actualizadas.");
    }
    setBusy(false);
  }

  async function createList(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newList.trim();
    if (!name) return;
    setBusy(true);
    setError(null);
    const response = await fetch("/api/conversation-tags", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, color: "blue" satisfies ConversationTagColor }),
    }).catch(() => null);
    const payload = await response?.json().catch(() => null) as { tag?: ConversationTagDto } | null;
    if (!response?.ok || !payload?.tag) {
      setError(errorText(payload, "No se pudo crear la lista"));
      setBusy(false);
      return;
    }
    const nextTags = [...tags, payload.tag];
    const nextAssigned = [...new Set([...assignedTagIds, payload.tag.id])];
    const assignment = await fetch(`/api/conversations/${conversation.id}/tags`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tagIds: nextAssigned }),
    }).catch(() => null);
    if (!assignment?.ok) {
      setError("Se creó la lista, pero no se pudo asignar al chat. Intenta marcarla en el menú.");
      setTags(nextTags);
      setNewList("");
      setCreateOpen(false);
      setBusy(false);
      return;
    }
    setTags(nextTags);
    setAssignedTagIds(nextAssigned);
    setNewList("");
    setCreateOpen(false);
    setNotice("Lista creada y asignada al chat.");
    onTagsChanged();
    setBusy(false);
  }

  return (
    <>
      <div
        ref={rootRef}
        role="menu"
        aria-label={`Opciones de ${conversation.contact.name || "la conversación"}`}
        style={{ left: x, top: y }}
        className="fixed z-[100] max-h-[min(82vh,580px)] w-[258px] overflow-y-auto rounded-xl border border-border-strong bg-popover p-1.5 text-popover-foreground shadow-[0_16px_48px_rgba(0,0,0,.42)]"
        onPointerDown={(event) => event.stopPropagation()}
        onContextMenu={(event) => event.preventDefault()}
      >
        <p
          className={cn(
            "min-h-[30px] px-3 py-2 text-xs leading-snug",
            whatsappUnavailable ? "text-warning-text" : "text-text-3"
          )}
          role="status"
        >
          {loading
            ? "Consultando WhatsApp Web…"
            : whatsappUnavailable
              ? state?.whatsapp.reason ?? "Sesión de WhatsApp Web no disponible"
              : "\u00a0"}
        </p>

        {!conversation.contact.isGroup && (
          <MenuItem
            icon={ContactRound}
            label={state?.whatsapp.savedContact ? "Ya está en contactos" : "Añadir a contactos"}
            disabled={busy || whatsappUnavailable || state?.whatsapp.savedContact}
            title={whatsappUnavailable ? disabledTitle : undefined}
            onClick={() => void run("addContact")}
          />
        )}
        <MenuItem
          icon={Archive}
          label={archived ? "Desarchivar chat" : "Archivar chat"}
          disabled={busy || whatsappUnavailable}
          title={whatsappUnavailable ? disabledTitle : undefined}
          onClick={() => void run("toggleArchive")}
        />
        <MenuItem
          icon={hidden ? Eye : EyeOff}
          label={hidden ? "Mostrar en la bandeja" : "Ocultar conversación"}
          hint="del CRM · compartido"
          disabled={busy}
          onClick={() => void run("toggleHidden")}
        />
        <MenuItem
          icon={state?.whatsapp.muted ? Volume2 : Bell}
          label={state?.whatsapp.muted ? "Activar notificaciones" : "Silenciar notificaciones"}
          arrow={!state?.whatsapp.muted}
          disabled={busy || whatsappUnavailable}
          title={whatsappUnavailable ? disabledTitle : undefined}
          onClick={() => {
            if (state?.whatsapp.muted) void run("unmute");
            else setMuteOpen((open) => !open);
          }}
        />
        {muteOpen && !state?.whatsapp.muted && (
          <div className="mb-1 ml-7 border-l border-border pl-1">
            <MenuItem icon={Clock3} label="8 horas" disabled={busy} onClick={() => void run("mute8Hours")} />
            <MenuItem icon={Clock3} label="1 semana" disabled={busy} onClick={() => void run("muteOneWeek")} />
            <MenuItem icon={Bell} label="Siempre" disabled={busy} onClick={() => void run("muteForever")} />
          </div>
        )}
        <MenuItem
          icon={Pin}
          label={state?.whatsapp.pinned ? "Desfijar chat" : "Fijar chat"}
          disabled={busy || whatsappUnavailable}
          title={whatsappUnavailable ? disabledTitle : undefined}
          onClick={() => void run("togglePin")}
        />
        <MenuItem icon={MailOpen} label="Marcar como no leído" disabled={busy} onClick={() => void run("markUnread")} />
        <MenuItem
          icon={Star}
          label={favorite ? "Quitar de favoritos" : "Añadir a Favoritos"}
          hint="del CRM"
          selected={favorite}
          disabled={busy}
          onClick={() => void run("toggleFavorite")}
        />
        <MenuItem
          icon={ListPlus}
          label="Añadir a una lista"
          hint="etiquetas del CRM"
          arrow
          disabled={busy}
          onClick={() => setListsOpen((open) => !open)}
        />
        {listsOpen && (
          <div className="mb-1 ml-7 border-l border-border pl-1">
            {activeTags.length === 0 ? (
              <p className="px-3 py-2 text-[11px] text-text-3">Aún no hay listas creadas.</p>
            ) : activeTags.map((tag) => {
              const checked = assignedTagIds.includes(tag.id);
              return (
                <MenuItem
                  key={tag.id}
                  icon={checked ? Check : ListPlus}
                  label={tag.name}
                  selected={checked}
                  disabled={busy}
                  onClick={() => void toggleListTag(tag.id)}
                />
              );
            })}
            {createOpen ? (
              <form onSubmit={(event) => void createList(event)} className="space-y-1.5 px-2 py-2">
                <input
                  autoFocus
                  maxLength={32}
                  value={newList}
                  onChange={(event) => setNewList(event.target.value)}
                  placeholder="Nombre de la lista"
                  aria-label="Nombre de la lista"
                  className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div className="flex justify-end gap-1">
                  <button type="button" className="rounded px-2 py-1 text-xs text-text-3 hover:bg-accent" onClick={() => setCreateOpen(false)}>Cancelar</button>
                  <button type="submit" disabled={busy || !newList.trim()} className="rounded bg-brand px-2 py-1 text-xs font-semibold text-brand-fg disabled:opacity-50">Crear</button>
                </div>
              </form>
            ) : (
              <MenuItem icon={ListPlus} label="Crear lista nueva…" disabled={busy} onClick={() => setCreateOpen(true)} />
            )}
          </div>
        )}
        {!conversation.contact.isGroup && (
          <MenuItem
            icon={Ban}
            label={state?.whatsapp.blocked ? "Desbloquear" : "Bloquear"}
            danger={!state?.whatsapp.blocked}
            disabled={busy || whatsappUnavailable}
            title={whatsappUnavailable ? disabledTitle : undefined}
            onClick={() => void run("toggleBlock")}
          />
        )}

        <div className="my-1 border-t border-border" />
        <MenuItem
          icon={MessageSquareOff}
          label="Vaciar chat…"
          danger
          disabled={busy || whatsappUnavailable}
          title={whatsappUnavailable ? disabledTitle : undefined}
          onClick={() => setConfirmClear(true)}
        />
        {canDelete && (
          <MenuItem
            icon={Trash2}
            label="Eliminar chat…"
            danger
            disabled={busy || whatsappUnavailable}
            title={whatsappUnavailable ? disabledTitle : undefined}
            onClick={() => {
              onClose();
              onDelete(conversation);
            }}
          />
        )}
        {error && <p className="mx-2 my-1 rounded-md bg-danger-tint px-2 py-1.5 text-[11px] text-danger-text" role="alert">{error}</p>}
        {notice && <p className="mx-2 my-1 rounded-md bg-success-tint px-2 py-1.5 text-[11px] text-success-text" role="status">{notice}</p>}
      </div>

      {confirmClear && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-overlay p-4" onClick={() => setConfirmClear(false)}>
          <div ref={clearDialogRef} role="dialog" aria-modal="true" aria-labelledby="clear-chat-title" className="w-full max-w-sm rounded-xl border bg-card p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <div className="mb-2 flex items-start justify-between gap-3">
              <h3 id="clear-chat-title" className="font-semibold">¿Vaciar este chat?</h3>
              <button type="button" aria-label="Cerrar" className="rounded p-1 text-text-3 hover:bg-accent" onClick={() => setConfirmClear(false)}><X className="h-4 w-4" /></button>
            </div>
            <p className="text-sm leading-relaxed text-text-2">Se borrará el historial y sus archivos de este chat en WhatsApp Web y en el CRM. El contacto y la conversación se conservarán.</p>
            <p className="mt-2 text-xs text-danger-text">Esta acción no se puede deshacer.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="rounded-md px-3 py-2 text-sm text-text-2 hover:bg-accent" disabled={busy} onClick={() => setConfirmClear(false)}>Cancelar</button>
              <button type="button" className="rounded-md bg-danger px-3 py-2 text-sm font-semibold text-danger-fg disabled:opacity-50" disabled={busy} onClick={() => void run("clear")}>{busy ? "Vaciando…" : "Vaciar chat"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function MenuItem({
  icon: Icon,
  label,
  hint,
  arrow,
  selected,
  danger,
  title,
  disabled,
  onClick,
}: {
  icon: typeof Archive;
  label: string;
  hint?: string;
  arrow?: boolean;
  selected?: boolean;
  danger?: boolean;
  title?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(ITEM, danger && "text-danger-text hover:bg-danger-tint focus-visible:bg-danger-tint", selected && "text-brand-text")}
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint && <span className="shrink-0 text-[10px] text-text-3">{hint}</span>}
      {arrow && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-text-3" />}
      {selected && !arrow && <Check className="h-3.5 w-3.5 shrink-0" />}
    </button>
  );
}
