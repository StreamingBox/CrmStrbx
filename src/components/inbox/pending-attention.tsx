"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, CheckCheck, Clock3, Headset, KeyRound, LoaderCircle, MessageSquareText, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { pendingWaitLabel, type PendingAttentionItem } from "@/lib/pending-attention";
import { AUTOMATION_REASON_LABELS } from "@/lib/automation-status";

type Page = { items: PendingAttentionItem[]; total: number; page: number; pages: number };
type MarkScope = "selected" | "snapshot";
const REASONS = [
  { id: "codigo", title: "Códigos pendientes", icon: KeyRound },
  { id: "soporte", title: "Soporte", icon: Headset },
  { id: "renovacion", title: "Renovaciones", icon: CalendarClock },
  { id: "venta", title: "Por responder", icon: MessageSquareText },
] as const;

export function PendingAttention({ onSelect }: { onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Page | null>(null);
  const [page, setPage] = useState(1);
  const [afterAway, setAfterAway] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<Map<string, string>>(() => new Map());
  const [marking, setMarking] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pageCheckbox = useRef<HTMLInputElement>(null);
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
    void fetch(`/api/conversations/pending-attention?page=${page}&afterAway=${afterAway ? 1 : 0}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Error al consultar pendientes");
        const next = await response.json() as Page;
        if (!Array.isArray(next.items) || !Number.isFinite(next.total)) throw new Error("Respuesta inválida");
        if (!controller.signal.aborted) setData(next);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { window.clearTimeout(timeout); if (!controller.signal.aborted) setLoading(false); });
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [page, revision, afterAway]);

  async function resumeWithAi(item: PendingAttentionItem) {
    setMarking(true); setActionError(null); setActionMessage(null);
    try {
      const response = await fetch(`/api/conversations/${encodeURIComponent(item.conversationId)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ reactivate: true, aiEnabled: true, resumePending: true }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? "No se pudo retomar el chat.");
      const status = result.reactivation?.status;
      if (status !== "queued" && status !== "no_pending") throw new Error(AUTOMATION_REASON_LABELS[status] ?? "No se pudo poner el turno en cola.");
      setActionMessage(status === "queued" ? "Turno retomado con IA. Puedes seguir usando el chat." : "El chat ya no tiene mensajes pendientes."); refresh();
    } catch (error) { setActionError(error instanceof Error ? error.message : "No se pudo retomar."); }
    finally { setMarking(false); }
  }

  const visibleIds = data?.items.map((item) => item.conversationId) ?? [];
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  const someVisibleSelected = visibleIds.some((id) => selected.has(id));
  useEffect(() => {
    if (pageCheckbox.current) pageCheckbox.current.indeterminate = someVisibleSelected && !allVisibleSelected;
  }, [allVisibleSelected, someVisibleSelected]);

  const togglePage = (checked: boolean) => setSelected((current) => {
    const next = new Map(current);
    for (const item of data?.items ?? []) {
      if (checked) next.set(item.conversationId, item.latestInboundMessageId);
      else next.delete(item.conversationId);
    }
    return next;
  });

  const markAttended = async (scope: MarkScope) => {
    if (scope === "selected" && selected.size === 0) return;
    setMarking(true); setActionError(null); setActionMessage(null);
    try {
      let snapshots: Array<{ conversationId: string; latestInboundMessageId: string }>;
      if (scope === "snapshot") {
        const snapshotResponse = await fetch(`/api/conversations/pending-attention?snapshot=1&afterAway=${afterAway ? 1 : 0}`, { cache: "no-store" });
        if (!snapshotResponse.ok) throw new Error("No se pudo preparar la lista actual de pendientes.");
        const snapshot = await snapshotResponse.json() as { total?: number; items?: Array<{ conversationId: string; latestInboundMessageId: string }> };
        if (!Array.isArray(snapshot.items) || !Number.isFinite(snapshot.total)) throw new Error("La lista de pendientes recibida no es válida.");
        if (snapshot.items.length > 5_000) throw new Error("Hay demasiados pendientes para una sola acción. Selecciona los chats por páginas.");
        if (!snapshot.items.length) {
          setActionMessage("No hay pendientes actuales para marcar.");
          refresh();
          return;
        }
        if (!window.confirm(`Se marcarán como atendidos los ${snapshot.total} pendientes actuales de los últimos 30 días. Los mensajes que lleguen después de esta confirmación seguirán pendientes. No se enviará ningún mensaje.`)) return;
        snapshots = snapshot.items;
      } else {
        snapshots = [...selected].map(([conversationId, latestInboundMessageId]) => ({ conversationId, latestInboundMessageId }));
      }
      const response = await fetch("/api/conversations/pending-attention", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, items: snapshots }),
      });
      const result = await response.json() as { marked?: number; error?: string | { message?: string } };
      const apiMessage = typeof result.error === "string" ? result.error : result.error?.message;
      if (!response.ok || !Number.isFinite(result.marked)) throw new Error(apiMessage ?? "No se pudieron marcar los pendientes.");
      setSelected(new Map()); setPage(1);
      setActionMessage(`Se marcaron ${result.marked} ${result.marked === 1 ? "conversación" : "conversaciones"} como atendidas.`);
      refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "No se pudieron marcar los pendientes.");
    } finally { setMarking(false); }
  };

  const groups = REASONS.map((reason) => ({
    ...reason,
    items: data?.items.filter((item) => item.reason === reason.id) ?? [],
  })).filter((group) => group.items.length > 0);

  return <>
    <button ref={trigger} type="button" aria-label="Ver pendientes de atención" onClick={() => { setPage(1); refresh(); setOpen(true); }}
      className="mt-2 flex max-w-full items-center gap-2 rounded-full border border-border-strong px-2.5 py-1 text-xs font-semibold text-text-2 hover:bg-accent">
      <Clock3 className="h-3.5 w-3.5 shrink-0" aria-hidden /> Pendientes
      <span className="rounded-full bg-warning-tint px-1.5 text-warning-text">{failed ? "!" : data?.total ?? "…"}</span>
    </button>
    <dialog ref={panel} aria-label="Pendientes de atención" className="fixed inset-0 m-auto max-h-[85dvh] w-[680px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border bg-popover p-4 text-foreground shadow-pop backdrop:bg-overlay"
      onCancel={(event) => { event.preventDefault(); setOpen(false); }}
      onClose={() => { setOpen(false); trigger.current?.focus(); }}
      onClick={(event) => { if (event.target === event.currentTarget) { const r = event.currentTarget.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) setOpen(false); } }}>
      <header className="mb-3 flex items-center gap-2"><h2 className="flex-1 text-base font-semibold">Pendientes de atención</h2>
        <Button size="sm" variant="ghost" aria-label="Actualizar pendientes" onClick={refresh} disabled={loading || marking}><RefreshCw className="h-4 w-4" /></Button>
        <Button size="sm" variant="ghost" aria-label="Cerrar pendientes" onClick={() => setOpen(false)}><X className="h-4 w-4" /></Button>
      </header>
      <p className="mb-3 text-xs text-text-3">Últimos 30 días · códigos y soportes primero, luego conversaciones por responder. Leído y atendido son estados distintos; el aviso de ausencia no cuenta como atención.</p>
      <label className="mb-3 flex items-center gap-2 text-xs"><input type="checkbox" checked={afterAway} onChange={(event) => { setAfterAway(event.target.checked); setPage(1); setSelected(new Map()); }} /> Con aviso de ausencia</label>
      {failed ? <div role="alert" className="rounded-lg border p-3 text-sm">No se pudieron cargar los pendientes. <Button size="sm" variant="outline" onClick={refresh}>Reintentar</Button></div>
        : loading && !data ? <p role="status" className="flex items-center gap-2 py-4 text-sm"><LoaderCircle className="h-4 w-4 animate-spin" /> Consultando pendientes…</p>
        : !data?.items.length ? <p className="py-6 text-sm text-text-2">No hay conversaciones pendientes de atención.</p>
        : <>
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border p-2.5">
            <label className="mr-auto flex cursor-pointer items-center gap-2 text-xs font-medium text-text-2">
              <input ref={pageCheckbox} type="checkbox" checked={allVisibleSelected} onChange={(event) => togglePage(event.currentTarget.checked)} disabled={marking} />
              Seleccionar esta página ({data.items.length})
            </label>
            <Button size="sm" variant="outline" disabled={!selected.size || marking} onClick={() => void markAttended("selected")}>
              {marking ? <LoaderCircle className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <CheckCheck className="mr-1.5 h-3.5 w-3.5" />}
              Marcar seleccionados ({selected.size})
            </Button>
            <Button size="sm" variant="outline" disabled={!data.total || marking} onClick={() => void markAttended("snapshot")}>
              Marcar todos ({data.total})
            </Button>
          </div>
          <p className="mb-3 text-[13px] leading-relaxed text-text-2">Marcar como atendido quita de esta lista los mensajes actuales. No los marca como leídos ni envía una respuesta. Si el cliente escribe después, el chat vuelve a pendientes.</p>
          {actionError && <p role="alert" className="mb-2 rounded-lg border border-danger-soft bg-danger-tint p-2 text-xs text-danger-text">{actionError}</p>}
          {actionMessage && <p role="status" className="mb-2 rounded-lg border border-success-soft bg-success-tint p-2 text-xs text-success-text">{actionMessage}</p>}
          <div className="max-h-[calc(85dvh-300px)] space-y-3 overflow-y-auto pr-1">
            {groups.map((group) => {
              const Icon = group.icon;
              return <section key={group.id} aria-label={group.title}>
                <h3 className="mb-1.5 flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-text-3">
                  <Icon className="h-3.5 w-3.5" aria-hidden /> {group.title}
                  <span className="rounded-full bg-accent px-1.5 py-0.5 normal-case tracking-normal text-text-2">{group.items.length}</span>
                </h3>
                <ul className="space-y-1.5">{group.items.map((item) => <li key={item.conversationId} className="flex min-w-0 items-stretch gap-2 rounded-lg border p-2 hover:bg-accent/50">
                  <label className="flex shrink-0 cursor-pointer items-center pl-1" aria-label={`Seleccionar conversación de ${item.name}`}>
                    <input type="checkbox" checked={selected.has(item.conversationId)} disabled={marking} onChange={(event) => {
                      const checked = event.currentTarget.checked;
                      setSelected((current) => {
                        const next = new Map(current);
                        if (checked) next.set(item.conversationId, item.latestInboundMessageId); else next.delete(item.conversationId);
                        return next;
                      });
                    }} />
                  </label>
                  <button type="button" className="min-w-0 flex-1 rounded-md p-1 text-left"
                    onClick={() => { setOpen(false); onSelect(item.conversationId); }}>
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><span className="min-w-0 break-words text-sm font-semibold">{item.name}</span><span className="text-xs text-warning-text">{pendingWaitLabel(item.receivedAt)}</span></div>
                    <p className="mt-1 text-xs text-text-3">{item.line ?? "WhatsApp"} · {new Date(item.receivedAt).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" })}</p>
                    <p className="mt-1 break-words text-[13px] leading-relaxed text-text-2">{item.preview}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <span className={item.unreadCount > 0
                        ? "rounded-full border border-info-soft bg-info-tint px-2 py-0.5 text-[11px] font-medium text-info-text"
                        : "rounded-full border border-border-strong bg-chip px-2 py-0.5 text-[11px] font-medium text-text-2"}>
                        {item.unreadCount > 0
                          ? `Sin leer · ${item.unreadCount} ${item.unreadCount === 1 ? "mensaje" : "mensajes"}`
                          : "Leído · pendiente de atención"}
                      </span>
                      {item.reopenedAfterReview && <span className="rounded-full border border-warning-soft bg-warning-tint px-2 py-0.5 text-[11px] font-medium text-warning-text">Nuevo mensaje desde que se marcó atendido</span>}
                    </div>
                    {item.afterAway && <p className="mt-1 text-xs text-warning-text">Recibió aviso de ausencia</p>}
                    {item.reason === "renovacion" && <p className="mt-1 text-xs text-text-2">{item.renewalOrder
                      ? `${item.renewalOrder.platform} · Orden ${item.renewalOrder.orderCode} · Vencimiento ${new Date(`${item.renewalOrder.expiresOn}T12:00:00-05:00`).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })}`
                      : "Confirma el pedido anterior en el chat."}</p>}
                    {item.automationReason && <p className="mt-1 text-xs text-text-3">{AUTOMATION_REASON_LABELS[item.automationReason] ?? "Requiere atención del equipo"}</p>}
                  </button>
                  {item.reason === "venta" && <Button size="sm" variant="outline" disabled={marking} onClick={() => void resumeWithAi(item)}>Retomar con IA</Button>}
                </li>)}</ul>
              </section>;
            })}
          </div>
        </>}
      {!!data?.total && <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs"><span>{data.total} pendientes · Página {data.page} de {data.pages}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={loading || data.page <= 1 || marking} onClick={() => setPage(data.page - 1)}>Anterior</Button><Button size="sm" variant="outline" disabled={loading || data.page >= data.pages || marking} onClick={() => setPage(data.page + 1)}>Siguiente</Button></div></footer>}
    </dialog>
  </>;
}
