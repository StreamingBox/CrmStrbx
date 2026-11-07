"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Clock3,
  FileText,
  MessageSquareReply,
  Paperclip,
  PencilLine,
  Send,
  Sticker,
  X,
} from "lucide-react";
import type { ConversationDto, MessageDto, TemplateDto } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CHANNEL_LABEL } from "@/lib/channels";
import { formatBytes, formatRemaining, formatRemainingLong, mediaLabel } from "./helpers";
import { TemplateSender } from "./template-sender";
import {
  insertQuickReplyText,
  matchQuickReplyCommand,
} from "@/lib/quick-replies";
import { imageFileFromClipboard } from "@/lib/clipboard-image";
import { StickerPicker } from "./sticker-picker";

type QuickReply = { id: string; shortcut: string; body: string };
type ActiveCommand = { start: number; query: string; cursor: number } | null;

export function Composer({
  conversation,
  focusRequest,
  onSend,
  onSent,
  replyToMessage,
  editingMessage,
  onCancelMessageAction,
  draftText,
  onDraftChange,
}: {
  conversation: ConversationDto;
  focusRequest: number;
  onSend: (text: string, replyToMessageId?: string) => Promise<string | null>;
  onSent: () => void;
  replyToMessage: MessageDto | null;
  editingMessage: MessageDto | null;
  onCancelMessageAction: () => void;
  draftText: string;
  onDraftChange: (text: string) => void;
}) {
  const [text, setText] = useState(draftText);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<TemplateDto[]>([]);
  const [quickReplies, setQuickReplies] = useState<QuickReply[]>([]);
  const [activeCommand, setActiveCommand] = useState<ActiveCommand>(null);
  const [activeSuggestion, setActiveSuggestion] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [sendAsSticker, setSendAsSticker] = useState(false);
  const [stickerPickerOpen, setStickerPickerOpen] = useState(false);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const stickerRef = useRef<HTMLInputElement>(null);
  const textRef = useRef(draftText);

  function updateText(value: string | ((current: string) => string)) {
    const next = typeof value === "function" ? value(textRef.current) : value;
    textRef.current = next;
    setText(next);
    if (!editingMessage) onDraftChange(next);
  }

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      taRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [conversation.id, focusRequest]);

  useEffect(() => {
    if (editingMessage) {
      const value = editingMessage.text ?? "";
      textRef.current = value;
      setText(value);
      setError(null);
      setFile(null);
      setSendAsSticker(false);
      if (filePreview) URL.revokeObjectURL(filePreview);
      setFilePreview(null);
      if (fileRef.current) fileRef.current.value = "";
      if (stickerRef.current) stickerRef.current.value = "";
    } else {
      // El texto temporal de edición no reemplaza el borrador guardado.
      textRef.current = draftText;
      setText(draftText);
    }
    if (taRef.current) taRef.current.style.height = "auto";
    requestAnimationFrame(autogrow);
  // The selected message ID is the action transition; changing its snapshot
  // after an SSE update must not overwrite text currently being edited.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingMessage?.id]);

  const matchingQuickReplies = useMemo(() => {
    if (!activeCommand) return [];
    return quickReplies
      .filter((reply) => reply.shortcut.startsWith(activeCommand.query))
      .slice(0, 8);
  }, [activeCommand, quickReplies]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/templates")
      .then((r) => (r.ok ? r.json() : { templates: [] }))
      .then((d: { templates?: TemplateDto[] }) => {
        if (!cancelled)
          setTemplates((d.templates ?? []).filter((t) => t.status === "approved"));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const quickReplyMenuOpen = activeCommand !== null;
  useEffect(() => {
    let cancelled = false;
    setQuickReplies([]);
    fetch("/api/quick-replies", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { quickReplies: [] }))
      .then((data: { quickReplies?: QuickReply[] }) => {
        if (!cancelled) setQuickReplies(data.quickReplies ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [quickReplyMenuOpen]);

  function updateActiveCommand(value: string, cursor: number) {
    const match = matchQuickReplyCommand(value, cursor);
    setActiveCommand(match ? { ...match, cursor } : null);
    setActiveSuggestion(0);
  }

  function chooseQuickReply(reply: QuickReply) {
    if (!activeCommand) return;
    const insertion = insertQuickReplyText(
      text,
      activeCommand.cursor,
      activeCommand.start,
      reply.body
    );
    updateText(insertion.text);
    setActiveCommand(null);
    requestAnimationFrame(() => {
      taRef.current?.focus();
      taRef.current?.setSelectionRange(insertion.cursor, insertion.cursor);
      autogrow();
    });
  }

  // La URL del preview de imagen se libera al reemplazar/limpiar el archivo.
  useEffect(() => {
    return () => {
      if (filePreview) URL.revokeObjectURL(filePreview);
    };
  }, [filePreview]);

  function autogrow() {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }

  function pickFile(f: File | null, asSticker = false) {
    if (filePreview) URL.revokeObjectURL(filePreview);
    setFile(f);
    setSendAsSticker(Boolean(f && asSticker));
    setFilePreview(f && (f.type.startsWith("image/") || /\.webp$/i.test(f.name)) ? URL.createObjectURL(f) : null);
    if (fileRef.current) fileRef.current.value = "";
    if (stickerRef.current) stickerRef.current.value = "";
    setError(null);
  }

  async function apiSend(path: string, init: RequestInit): Promise<string | null> {
    const res = await fetch(path, init);
    if (res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      error?: { message?: string };
      message?: string;
    } | null;
    return data?.error?.message ?? data?.message ?? `Error ${res.status}`;
  }

  async function submit() {
    setError(null);

    if (editingMessage) {
      if (file) {
        setError("Quita el adjunto antes de editar el mensaje");
        return;
      }
      const value = text.trim();
      if (!value || sending) return;
      setSending(true);
      const err = await apiSend(
        `/api/conversations/${encodeURIComponent(conversation.id)}/messages/${encodeURIComponent(editingMessage.id)}/edit`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: value }),
        }
      );
      setSending(false);
      if (err) {
        setError(err);
        return;
      }
      textRef.current = "";
      setText("");
      onCancelMessageAction();
      onSent();
      return;
    }

    if (replyToMessage && file) {
      setError("Quita el adjunto para enviar una respuesta citada");
      return;
    }

    if (file && !replyToMessage) {
      // El adjunto sí espera: sube el archivo y no tiene sentido encolar otro
      // mientras tanto.
      if (sending) return;
      setSending(true);
      const form = new FormData();
      form.set("file", file);
      const sendingSticker = sendAsSticker;
      if (sendingSticker) form.set("asSticker", "true");
      const caption = text.trim();
      if (caption && !sendingSticker) form.set("caption", caption);
      const err = await apiSend(
        `/api/conversations/${conversation.id}/messages/media`,
        { method: "POST", body: form }
      );
      setSending(false);
      if (err) {
        setError(err);
        return;
      }
      pickFile(null);
      if (!sendingSticker) updateText("");
      if (taRef.current && !sendingSticker) taRef.current.style.height = "auto";
      onSent();
      return;
    }

    const value = text.trim();
    if (!value) return;
    // Aquí NO se espera al servidor. Enviar tarda ~1.5 s (el viaje a Meta) y
    // durante ese rato el renglón siguiente se escribía encima del anterior y
    // salía todo como un solo mensaje. El campo se limpia ya; la burbuja
    // "enviando" del hilo es la que informa el estado real.
    updateText("");
    if (taRef.current) taRef.current.style.height = "auto";
    const err = await onSend(value, replyToMessage?.id);
    if (err) {
      setError(err);
      // Lo que no salió vuelve al campo. Si ya empezaste a escribir otra cosa
      // se antepone en vez de pisarte: nada se pierde en silencio.
      updateText((actual) => (actual ? `${value}\n${actual}` : value));
      taRef.current?.focus();
      setTimeout(autogrow, 0);
    } else if (replyToMessage) {
      onCancelMessageAction();
    }
  }

  // 022 — TikTok no tiene plantillas ni otra forma de reabrir: con la ventana
  // cerrada no hay nada que ofrecer, solo decir qué pasa y qué lo arregla.
  if (conversation.windowPolicyApplies && !conversation.windowOpen && conversation.channel === "tiktok") {
    return (
      <div className="border-t bg-background px-[18px] py-3.5">
        <div className="flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-3 text-sm text-warning-text">
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} />
          <div>
            <p className="font-medium">La ventana de 48 horas de TikTok está cerrada.</p>
            <p className="opacity-80">
              TikTok solo deja contestar dentro de las 48 horas siguientes al
              último mensaje del cliente, y no permite reabrir la conversación.
              Podrás escribirle cuando vuelva a mandar un mensaje.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 024 — Instagram y Messenger no tienen plantillas. Pasadas 24 horas una
  // persona todavía puede contestar (hasta 7 días, sigue abajo con su aviso);
  // pasado ese plazo no hay nada que ofrecer salvo esperar al cliente.
  const human = conversation.humanWindow;
  const canal = CHANNEL_LABEL[conversation.channel];
  if (conversation.windowPolicyApplies && !conversation.windowOpen && human && !human.open) {
    return (
      <div className="border-t bg-background px-[18px] py-3.5">
        <div
          data-window="closed"
          className="flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-3 text-sm text-warning-text"
        >
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} />
          <div>
            <p className="font-medium">La ventana de atención de {canal} está cerrada.</p>
            <p className="opacity-80">
              {canal} deja contestar hasta 7 días después del último mensaje
              del cliente, y no tiene plantillas para reabrir la conversación.
              Podrás escribirle cuando vuelva a mandar un mensaje.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (conversation.windowPolicyApplies && !conversation.windowOpen && !human) {
    return (
      <div className="border-t bg-background px-[18px] py-3.5">
        <div className="mb-3 flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-3 text-sm text-warning-text">
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} />
          <div>
            <p className="font-medium">La ventana de 24 horas está cerrada.</p>
            <p className="opacity-80">
              WhatsApp solo permite texto libre dentro de las 24 horas
              siguientes al último mensaje del cliente. Para retomar la
              conversación, envía una plantilla aprobada.
            </p>
          </div>
        </div>
        <TemplateSender conversationId={conversation.id} onSent={onSent} />
      </div>
    );
  }

  const canSubmit = file !== null || text.trim().length > 0;

  const soloPersona = conversation.windowPolicyApplies && !conversation.windowOpen && Boolean(human?.open);

  return (
    <div className="border-t bg-background px-[18px] pb-3.5 pt-3">
      {soloPersona && (
        <div
          data-window="human"
          className="mb-2.5 flex items-start gap-2 rounded-md border border-info-soft bg-info-tint p-2.5 text-xs text-info-text"
        >
          <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
          <p>
            <span className="font-semibold">Solo puede contestar una persona.</span>{" "}
            Pasaron más de 24 horas desde el último mensaje del cliente: {canal}{" "}
            te deja responder a ti hasta 7 días, al agente ya no.
          </p>
        </div>
      )}
      {(replyToMessage || editingMessage) && (
        <div className="mb-2 flex items-start gap-2 rounded-lg border border-border-strong bg-subtle px-3 py-2">
          {editingMessage ? (
            <PencilLine className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
          ) : (
            <MessageSquareReply className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold">
              {editingMessage ? "Editando mensaje" : `Respondiendo a ${replyToMessage?.senderName ?? (replyToMessage?.direction === "out" ? "ti" : "este mensaje")}`}
            </p>
            <p className="truncate text-xs text-text-3">
              {editingMessage
                ? editingMessage.text
                : replyToMessage?.text || (replyToMessage?.media ? mediaLabel(replyToMessage.media.kind) : mediaLabel(replyToMessage?.type ?? "text"))}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelMessageAction}
            aria-label="Cancelar respuesta o edición"
            className="rounded p-1 text-text-3 hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
      {templates.length > 0 && !conversation.whatsappAccount && !file && (
        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {templates.slice(0, 4).map((t) => (
            <button
              key={t.id}
              className="rounded-full border border-border-strong bg-background px-3 py-1 text-xs font-semibold text-text-2 transition-colors hover:border-brand hover:bg-brand-tint hover:text-brand-text"
              onClick={() => {
                const firstName = conversation.contact.name.split(" ")[0] ?? "";
                updateText(t.body.replace(/\{\{\s*1\s*\}\}/g, firstName));
                taRef.current?.focus();
                setTimeout(autogrow, 0);
              }}
              title={t.body}
            >
              {t.name.replace(/_/g, " ")}
            </button>
          ))}
        </div>
      )}

      {file && (
        <div className="mb-2.5 flex items-center gap-2.5 rounded-md border bg-subtle p-2.5">
          {filePreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={filePreview}
              alt={file.name}
              className="h-14 w-14 rounded object-cover"
            />
          ) : (
            <FileText className="h-8 w-8 shrink-0 text-brand" strokeWidth={1.5} />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-xs text-text-3">
              {formatBytes(file.size)} · {sendAsSticker ? "se enviará como sticker" : "el texto de abajo va como pie del adjunto"}
            </p>
          </div>
          <button
            onClick={() => pickFile(null)}
            aria-label="Quitar adjunto"
            className="rounded p-1 text-text-3 hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </div>
      )}

      {/* La caja de escritura en píldora, como la del mockup de la landing */}
      <div className="relative flex items-end gap-2 rounded-[23px] border border-border-strong bg-background py-1.5 pl-2 pr-1.5 shadow-sm transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand-soft">
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
        />
        <input
          ref={stickerRef}
          type="file"
          accept="image/webp,.webp"
          className="hidden"
          onChange={(e) => pickFile(e.target.files?.[0] ?? null, true)}
        />
        {/* 028: solo lo que el canal puede mandar; en las redes, la caja sola. */}
        {conversation.composer.media && !editingMessage && (
          <div className="flex shrink-0 items-center gap-0.5">
            {!replyToMessage && <button
              onClick={() => fileRef.current?.click()}
              aria-label="Adjuntar archivo"
              title="Adjuntar imagen, video, audio o documento"
              className="rounded p-1.5 text-text-3 transition-colors hover:bg-secondary hover:text-foreground"
            >
              <Paperclip className="h-[18px] w-[18px]" strokeWidth={1.7} />
            </button>}
            {conversation.channel === "whatsapp" && (!replyToMessage || conversation.whatsappAccount) && (
              <button
                data-sticker-trigger
                onClick={() => setStickerPickerOpen((open) => !open)}
                aria-label="Elegir sticker"
                aria-expanded={stickerPickerOpen}
                title="Tus stickers de WhatsApp"
                className="rounded p-1.5 text-text-3 transition-colors hover:bg-secondary hover:text-foreground"
              >
                <Sticker className="h-[18px] w-[18px]" strokeWidth={1.7} />
              </button>
            )}
          </div>
        )}
        {stickerPickerOpen && <StickerPicker
          onClose={() => { setStickerPickerOpen(false); taRef.current?.focus(); }}
          onImport={() => { setStickerPickerOpen(false); stickerRef.current?.click(); }}
          onSend={async (stickerAssetId) => {
            if (sending) return "Ya hay un envío en curso";
            setSending(true);
            try {
              const error = await apiSend(`/api/conversations/${conversation.id}/messages/media`, {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  stickerAssetId,
                  ...(replyToMessage ? { replyToMessageId: replyToMessage.id } : {}),
                }),
              });
              if (!error) {
                onSent();
                if (replyToMessage) onCancelMessageAction();
              }
              return error;
            } finally { setSending(false); }
          }}
        />}
        {activeCommand && !file && (
          <div
            role="listbox"
            aria-label="Respuestas rápidas"
            className="absolute bottom-[calc(100%+0.6rem)] left-0 z-30 max-h-64 w-full overflow-y-auto rounded-lg border border-border-strong bg-background p-1.5 shadow-lg"
          >
            {matchingQuickReplies.length > 0 ? (
              matchingQuickReplies.map((reply, index) => (
                <button
                  key={reply.id}
                  type="button"
                  role="option"
                  aria-selected={index === activeSuggestion}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => chooseQuickReply(reply)}
                  className={cn(
                    "block w-full rounded-md px-3 py-2 text-left transition-colors",
                    index === activeSuggestion ? "bg-brand-tint" : "hover:bg-accent"
                  )}
                >
                  <span className="block font-mono text-xs font-semibold text-brand-text">
                    /{reply.shortcut}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {reply.body}
                  </span>
                </button>
              ))
            ) : (
              <p className="px-3 py-2 text-xs text-muted-foreground">
                No hay coincidencias. Crea respuestas en Ajustes → Respuestas rápidas.
              </p>
            )}
          </div>
        )}
        <textarea
          ref={taRef}
          placeholder={editingMessage ? "Corrige el mensaje…" : file ? (sendAsSticker ? "Sticker listo para enviar…" : "Pie del adjunto (opcional)…") : "Escribe una respuesta…"}
          value={text}
          rows={1}
          onChange={(e) => {
            updateText(e.target.value);
            updateActiveCommand(e.target.value, e.target.selectionStart);
            autogrow();
          }}
          onPaste={(event) => {
            const image = imageFileFromClipboard(event.clipboardData);
            if (!image) return;
            event.preventDefault();
            pickFile(image);
          }}
          onClick={(e) => updateActiveCommand(e.currentTarget.value, e.currentTarget.selectionStart)}
          onKeyUp={(e) => {
            if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
              updateActiveCommand(e.currentTarget.value, e.currentTarget.selectionStart);
            }
          }}
          onKeyDown={(e) => {
            if (activeCommand && matchingQuickReplies.length > 0) {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveSuggestion((index) => (index + 1) % matchingQuickReplies.length);
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveSuggestion(
                  (index) => (index - 1 + matchingQuickReplies.length) % matchingQuickReplies.length
                );
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setActiveCommand(null);
                return;
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                const selected = matchingQuickReplies[activeSuggestion];
                if (selected) chooseQuickReply(selected);
                return;
              }
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          className="max-h-[120px] w-full resize-none self-center bg-transparent py-1 text-sm leading-relaxed outline-none placeholder:text-text-3"
          readOnly={sendAsSticker}
        />
        <button
          onClick={() => void submit()}
          disabled={sending || !canSubmit || Boolean(replyToMessage && file)}
          aria-label={editingMessage ? "Guardar edición" : "Enviar"}
          className={cn(
            "flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-full bg-brand text-brand-fg transition-[opacity,background-color] hover:bg-brand-hover",
            (sending || !canSubmit) && "opacity-40"
          )}
        >
          <Send className="h-4 w-4" strokeWidth={1.7} />
        </button>
      </div>
      <div className="mt-1.5 flex items-center justify-between">
        {error ? <p className="text-xs text-destructive">{error}</p> : <span />}
        {conversation.windowPolicyApplies && (
          <p className="font-mono text-[10.5px] tracking-[0.04em] text-text-3">
            {soloPersona
              ? `Ventana humana · quedan ${formatRemainingLong(human!.remainingMs)}`
              : `Ventana abierta · quedan ${formatRemaining(conversation.windowRemainingMs)}`}
          </p>
        )}
      </div>
    </div>
  );
}
