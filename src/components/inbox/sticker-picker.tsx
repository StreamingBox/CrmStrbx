"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw, X } from "lucide-react";
import type { ImportedSticker } from "@/lib/stickers";

export function StickerPicker({ onSend, onImport, onClose }: {
  onSend: (assetId: string) => Promise<string | null>;
  onImport: () => void;
  onClose: () => void;
}) {
  const [stickers, setStickers] = useState<ImportedSticker[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(0);
  const [revision, setRevision] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void fetch("/api/stickers", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("No se pudieron cargar tus stickers");
        const body = await response.json() as { stickers?: ImportedSticker[]; unavailable?: number };
        if (controller.signal.aborted) return;
        setStickers(Array.isArray(body.stickers) ? body.stickers : []);
        setUnavailable(body.unavailable ?? 0);
      }).catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "No se pudieron cargar tus stickers");
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-sticker-trigger]")) return;
      if (event.target instanceof Node && !root.current?.contains(event.target)) closeRef.current();
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);

  return <div ref={root} role="dialog" aria-label="Stickers importados de WhatsApp"
    onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}
    className="absolute bottom-[calc(100%+0.6rem)] left-0 z-40 w-[min(23rem,calc(100vw-3rem))] overflow-hidden rounded-xl border border-border-strong bg-background shadow-xl">
    <div className="flex items-center justify-between border-b px-3 py-2">
      <span className="text-sm font-semibold">Tus stickers · {stickers.length}</span>
      <div className="flex gap-1">
        <button type="button" aria-label="Actualizar stickers" title="Actualizar stickers" disabled={loading || sending}
          onClick={() => setRevision((value) => value + 1)} className="rounded p-1.5 hover:bg-accent disabled:opacity-40"><RefreshCw className="h-4 w-4" /></button>
        <button type="button" aria-label="Cerrar stickers" onClick={onClose} className="rounded p-1.5 hover:bg-accent"><X className="h-4 w-4" /></button>
      </div>
    </div>
    <p className="px-3 py-2 text-xs text-text-3">Importados de tus conversaciones. Toca uno para enviarlo.</p>
    {loading ? <p role="status" className="flex items-center justify-center gap-2 p-8 text-sm"><LoaderCircle className="h-4 w-4 animate-spin" /> Cargando stickers…</p>
      : <div className="grid max-h-72 grid-cols-4 gap-1 overflow-y-auto px-2 pb-2" aria-busy={sending}>
        {stickers.map((sticker, index) => <button key={sticker.assetId} type="button" disabled={sending}
          aria-label={`Enviar sticker ${index + 1}${sticker.animated ? " animado" : ""}`} title="Enviar sticker"
          className="aspect-square rounded-lg p-1 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          onClick={() => {
            if (sending) return;
            setSending(true); setError(null);
            void onSend(sticker.assetId).then((message) => {
              if (message) setError(message); else onClose();
            }).catch(() => setError("No se pudo confirmar el envío. Revisa el chat antes de reintentar."))
              .finally(() => setSending(false));
          }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={sticker.url} alt={`Sticker ${index + 1}`} loading="lazy" className="h-full w-full object-contain" />
        </button>)}
        {stickers.length === 0 && <p className="col-span-4 p-5 text-center text-sm text-text-3">Los stickers de los chats sincronizados aparecerán aquí.</p>}
      </div>}
    {error && <p role="alert" className="px-3 py-2 text-xs text-danger-text">{error}</p>}
    {unavailable > 0 && <p className="px-3 pb-2 text-xs text-text-3">{unavailable} pendientes de recuperar desde WhatsApp. La sincronización vuelve a intentarlo.</p>}
    <button type="button" onClick={onImport} disabled={sending} className="w-full border-t px-3 py-2.5 text-left text-xs font-semibold hover:bg-accent">Importar un sticker WebP…</button>
  </div>;
}
