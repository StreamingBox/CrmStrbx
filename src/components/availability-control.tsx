"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, LoaderCircle, Moon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { canConfigure } from "@/lib/auth/roles";
import { AWAY_MESSAGE } from "@/lib/away-mode";

export function AvailabilityControl({ role }: { role: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changing = useRef(false);
  const revision = useRef(0);
  const alive = useRef(false);
  const editable = canConfigure(role);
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

  return <section aria-label="Disponibilidad de atención" className="shrink-0 border-b bg-subtle px-3 py-1.5 sm:px-4">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      <p className="flex min-w-0 items-center gap-2 text-xs sm:text-sm" role="status" aria-live="polite">
        {enabled === null ? <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" aria-hidden /> : enabled ? <Moon className="h-4 w-4 shrink-0 text-warning-text" aria-hidden /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-success-text" aria-hidden />}
        <span>{enabled === null ? "Consultando disponibilidad…" : enabled ? "No disponible · aviso automático activo" : "Disponible"}</span>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <details className="max-w-full text-xs text-text-3"><summary className="cursor-pointer">Ver aviso</summary><div className="max-w-sm space-y-2 py-2"><p>{AWAY_MESSAGE}</p><p>Una vez por chat y activación. Excluye grupos, revendedores y contactos personales o con respuestas desactivadas.</p></div></details>
        {editable && <Button type="button" size="sm" variant={enabled ? "secondary" : "outline"}
          aria-pressed={Boolean(enabled)} aria-label={enabled ? "Desactivar modo no disponible" : "Activar modo no disponible"}
          disabled={busy || enabled === null} onClick={() => void toggle()}>
          {busy ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Moon className="mr-2 h-4 w-4" aria-hidden />}
          {busy ? "Guardando…" : enabled ? "Volver a disponible" : "No disponible"}
        </Button>}
      </div>
    </div>
    {error && <div role="alert" className="mt-1 flex flex-wrap items-center gap-2 text-xs text-danger-text">{error}<Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => { setError(""); void read().catch(() => setError("No se pudo consultar la disponibilidad.")); }}>Reintentar</Button></div>}
  </section>;
}
