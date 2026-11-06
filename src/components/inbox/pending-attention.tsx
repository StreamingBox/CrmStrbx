"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Clock3, LoaderCircle, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { pendingWaitLabel, type PendingAttentionItem } from "@/lib/pending-attention";

type Page = { items: PendingAttentionItem[]; total: number; page: number; pages: number };
const REASON = { codigo: "Código", soporte: "Soporte", venta: "Por responder" };
export function PendingAttention({ onSelect }: { onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Page | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const panel = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => { if (open) panel.current?.showModal(); else panel.current?.close(); }, [open]);
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 30_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [refresh]);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setFailed(false);
    const timeout = window.setTimeout(() => { controller.abort(); setFailed(true); setLoading(false); }, 10_000);
    void fetch(`/api/conversations/pending-attention?page=${page}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Error al consultar pendientes");
        const next = await response.json() as Page;
        if (!Array.isArray(next.items) || !Number.isFinite(next.total)) throw new Error("Respuesta inválida");
        if (!controller.signal.aborted) setData(next);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { window.clearTimeout(timeout); if (!controller.signal.aborted) setLoading(false); });
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [page, revision]);
  return <>
    <button ref={trigger} type="button" aria-label="Ver pendientes de atención" onClick={() => { setPage(1); refresh(); setOpen(true); }}
      className="mt-2 flex max-w-full items-center gap-2 rounded-full border border-border-strong px-2.5 py-1 text-xs font-semibold text-text-2 hover:bg-accent">
      <Clock3 className="h-3.5 w-3.5 shrink-0" aria-hidden /> Pendientes
      <span className="rounded-full bg-warning-tint px-1.5 text-warning-text">{failed ? "!" : data?.total ?? "…"}</span>
    </button>
    <dialog ref={panel} aria-label="Pendientes de atención" className="fixed inset-0 m-auto max-h-[85dvh] w-[640px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border bg-popover p-4 text-foreground shadow-pop backdrop:bg-overlay"
      onCancel={(event) => { event.preventDefault(); setOpen(false); }}
      onClose={() => { setOpen(false); trigger.current?.focus(); }}
      onClick={(event) => { if (event.target === event.currentTarget) { const r = event.currentTarget.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) setOpen(false); } }}>
      <header className="mb-3 flex items-center gap-2"><h2 className="flex-1 text-base font-semibold">Pendientes de atención</h2>
        <Button size="sm" variant="ghost" aria-label="Actualizar pendientes" onClick={refresh} disabled={loading}><RefreshCw className="h-4 w-4" /></Button>
        <Button size="sm" variant="ghost" aria-label="Cerrar pendientes" onClick={() => setOpen(false)}><X className="h-4 w-4" /></Button>
      </header>
      <p className="mb-3 text-xs text-text-3">Últimos 30 días · códigos y soportes primero. El aviso de ausencia no cuenta como una respuesta de atención.</p>
      {failed ? <div role="alert" className="rounded-lg border p-3 text-sm">No se pudieron cargar los pendientes. <Button size="sm" variant="outline" onClick={refresh}>Reintentar</Button></div>
        : loading ? <p role="status" className="flex items-center gap-2 py-4 text-sm"><LoaderCircle className="h-4 w-4 animate-spin" /> Consultando pendientes…</p>
        : !data?.items.length ? <p className="py-6 text-sm text-text-2">No hay conversaciones pendientes de atención.</p>
        : <ul className="max-h-[calc(85dvh-220px)] space-y-2 overflow-y-auto pr-1">{data.items.map((item) => <li key={item.conversationId}><button type="button" className="w-full min-w-0 rounded-lg border p-3 text-left hover:bg-accent"
          onClick={() => { setOpen(false); onSelect(item.conversationId); }}>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><span className="min-w-0 break-words text-sm font-semibold">{item.name}</span><span className="text-xs text-warning-text">{REASON[item.reason]} · {pendingWaitLabel(item.receivedAt)}</span></div>
          <p className="mt-1 text-xs text-text-3">{item.line ?? "WhatsApp"} · {new Date(item.receivedAt).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" })}</p>
          <p className="mt-1 break-words text-xs text-text-2">{item.preview}</p>
          {item.afterAway && <p className="mt-1 text-xs text-warning-text">Recibió aviso de ausencia</p>}
        </button></li>)}</ul>}
      {!!data?.total && <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs"><span>{data.total} pendientes · Página {data.page} de {data.pages}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={loading || data.page <= 1} onClick={() => setPage(data.page - 1)}>Anterior</Button><Button size="sm" variant="outline" disabled={loading || data.page >= data.pages} onClick={() => setPage(data.page + 1)}>Siguiente</Button></div></footer>}
    </dialog>
  </>;
}
