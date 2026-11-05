"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CheckCircle2, LoaderCircle, Moon, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { canConfigure } from "@/lib/auth/roles";
import { AWAY_MESSAGE } from "@/lib/away-mode";
import { cn } from "@/lib/utils";

export function AvailabilityControl({ role, collapsed = false }: { role: string; collapsed?: boolean }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 12, top: 80 });
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changing = useRef(false);
  const revision = useRef(0);
  const alive = useRef(false);
  const editable = canConfigure(role);
  useEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    if (open && !panel.open) panel.showModal();
    if (!open && panel.open) panel.close();
  }, [open]);

  const updatePosition = useCallback(() => {
    const rect = trigger.current?.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 24);
    setPosition({
      left: window.innerWidth >= 1024 && rect ? Math.max(12, Math.min(rect.right + 10, window.innerWidth - width - 12)) : (window.innerWidth - width) / 2,
      top: Math.max(12, Math.min(rect?.top ?? 80, window.innerHeight - 380)),
    });
  }, []);
  useEffect(() => {
    if (!open) return;
    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [open, updatePosition]);
  function showPanel() {
    updatePosition();
    setOpen(true);
  }
  const read = useCallback(async () => {
    const requestRevision = ++revision.current;
    const response = await fetch("/api/settings/availability", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error("No se pudo consultar la disponibilidad.");
    const data = await response.json() as { enabled?: unknown };
    if (typeof data.enabled !== "boolean") throw new Error("La disponibilidad no tiene un estado válido.");
    if (alive.current && requestRevision === revision.current) { setEnabled(data.enabled); setError(""); }
  }, []);

  useEffect(() => {
    alive.current = true;
    const refresh = () => {
      if (document.visibilityState !== "visible" || changing.current) return;
      void read().catch(() => { if (alive.current) setError("No se pudo consultar la disponibilidad. Reintenta para comprobar su estado."); });
    };
    refresh(); const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh); window.addEventListener("focus", refresh);
    return () => { alive.current = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); window.removeEventListener("focus", refresh); };
  }, [read]);

  async function toggle() {
    if (enabled === null || changing.current || !editable) return;
    revision.current++;
    changing.current = true; setBusy(true); setError("");
    try {
      const response = await fetch("/api/settings/availability", { method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: !enabled }), signal: AbortSignal.timeout(20_000) });
      const data = await response.json().catch(() => null) as { enabled?: unknown; error?: { message?: string } } | null;
      if (!response.ok || typeof data?.enabled !== "boolean") throw new Error(data?.error?.message || "No se pudo confirmar el cambio de disponibilidad.");
      if (alive.current) setEnabled(data.enabled);
    } catch (err) {
      // Un timeout no significa que el servidor no haya guardado el cambio.
      await read().catch(() => { if (alive.current) setEnabled(null); });
      if (alive.current) setError(err instanceof Error && !["TimeoutError", "AbortError", "TypeError"].includes(err.name) ? err.message : "No se pudo confirmar el cambio. Comprueba el estado antes de volver a intentarlo.");
    } finally { changing.current = false; if (alive.current) setBusy(false); }
  }

  return <>
    <button ref={trigger} type="button" onClick={showPanel}
      aria-label="Disponibilidad de atención" aria-haspopup="dialog" aria-expanded={open}
      title={error ? "Revisar disponibilidad" : enabled ? "No disponible: aviso automático activo" : "Disponibilidad de atención"}
      data-availability={enabled === null ? "loading" : enabled ? "away" : "available"}
      className={cn("relative flex w-full items-center gap-[10px] rounded-sm px-2.5 py-2.5 text-left text-[13.5px] font-semibold text-text-2 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:py-2",
        enabled && "bg-warning-tint text-warning-text", collapsed && "lg:justify-center lg:gap-0 lg:px-0")}>
      {enabled === null ? <LoaderCircle className="h-5 w-5 shrink-0 animate-spin" aria-hidden /> : <Moon className="h-5 w-5 shrink-0" strokeWidth={1.8} aria-hidden />}
      <span className={cn("min-w-0 flex-1 truncate", collapsed && "lg:hidden")}>{enabled === null ? "Disponibilidad" : enabled ? "No disponible" : "Disponible"}</span>
      <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", error ? "bg-danger-text" : enabled ? "bg-warning-text" : "bg-success-text",
        collapsed && "lg:absolute lg:right-1 lg:top-1")} />
    </button>
    <dialog ref={dialog} aria-labelledby={titleId}
      className="fixed m-0 max-h-[calc(100dvh-24px)] w-[320px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-border-strong bg-popover p-4 text-foreground shadow-pop backdrop:bg-overlay"
      style={{ left: position.left, top: position.top, right: "auto", bottom: "auto" }}
      onCancel={(event) => { event.preventDefault(); setOpen(false); }}
      onClose={() => { setOpen(false); trigger.current?.focus(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) setOpen(false);
      }}>
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-sm font-semibold">Disponibilidad de atención</h2>
        <button type="button" aria-label="Cerrar disponibilidad" onClick={() => setOpen(false)} className="rounded p-1 text-text-3 hover:bg-accent hover:text-foreground"><X className="h-4 w-4" aria-hidden /></button>
      </header>
      <p className="mb-3 flex items-center gap-2 text-sm" role="status" aria-live="polite">
        {enabled === null ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : enabled ? <Moon className="h-4 w-4 text-warning-text" aria-hidden /> : <CheckCircle2 className="h-4 w-4 text-success-text" aria-hidden />}
        {enabled === null ? "Consultando disponibilidad…" : enabled ? "No disponible · aviso automático activo" : "Disponible"}
      </p>
      <p className="rounded-lg border bg-subtle p-3 text-xs leading-relaxed text-text-2">{AWAY_MESSAGE}</p>
      <p className="my-3 text-xs leading-relaxed text-text-3">Una vez por chat y activación. Excluye grupos, revendedores y contactos personales o con respuestas desactivadas.</p>
      {editable && <Button type="button" size="sm" className="w-full" variant={enabled ? "secondary" : "outline"}
          aria-pressed={Boolean(enabled)} aria-label={enabled ? "Desactivar modo no disponible" : "Activar modo no disponible"}
          disabled={busy || enabled === null} onClick={() => void toggle()}>
          {busy ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Moon className="mr-2 h-4 w-4" aria-hidden />}
          {busy ? "Guardando…" : enabled ? "Volver a disponible" : "No disponible"}
        </Button>}
    {error && <div role="alert" className="mt-1 flex flex-wrap items-center gap-2 text-xs text-danger-text">{error}<Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => { setError(""); void read().catch(() => setError("No se pudo consultar la disponibilidad.")); }}>Reintentar</Button></div>}
    </dialog>
  </>;
}
