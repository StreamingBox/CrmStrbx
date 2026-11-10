"use client";
import { useEffect, useState } from "react";
import { AUTOMATION_REASON_LABELS, type AutomationEventDto } from "@/lib/automation-status";
export function AutomationStatus({ conversationId, revision }: { conversationId: string; revision: number }) {
  const [data, setData] = useState<{ reason: string | null; events: AutomationEventDto[] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController(); setData(null); setFailed(false);
    void fetch(`/api/conversations/${encodeURIComponent(conversationId)}/automation`, { cache: "no-store", signal: controller.signal })
      .then(async (r) => { if (!r.ok) throw new Error(); return r.json(); }).then((value) => { if (!controller.signal.aborted) setData(value); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [conversationId, revision]);
  return <div className="mt-2 border-t pt-2 text-[11px] leading-relaxed text-text-3">
    <p role="status">{failed ? "No se pudo consultar el estado del agente." : !data ? "Consultando estado…" : data.reason ? AUTOMATION_REASON_LABELS[data.reason] ?? data.reason : "IA lista para nuevos mensajes elegibles"}</p>
    {!!data?.events.length && <details className="mt-2"><summary className="cursor-pointer font-medium">Actividad de IA y control</summary>
      <ol className="mt-2 space-y-1.5">{data.events.map((event, index) => <li key={`${event.createdAt}-${index}`}>
        <span className="block">{AUTOMATION_REASON_LABELS[event.reason] ?? event.reason}{event.actorId ? " · operador" : ""}</span>
        <time className="text-[10px]">{new Date(event.createdAt).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" })}</time>
      </li>)}</ol>
    </details>}
  </div>;
}
