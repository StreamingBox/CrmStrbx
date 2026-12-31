"use client";
import { useEffect, useState } from "react";
import { automationReasonLabel, netflixCodeRequestStatusText, type AutomationEventDto, type NetflixCodeRequestDto } from "@/lib/automation-status";
export function AutomationStatus({ conversationId, revision }: { conversationId: string; revision: number }) {
  const [data, setData] = useState<{ reason: string | null; events: AutomationEventDto[]; codeRequest: NetflixCodeRequestDto | null } | null>(null);
  const [failed, setFailed] = useState(false);
  const [pollRevision, setPollRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setData(null); setFailed(false);
    void fetch(`/api/conversations/${encodeURIComponent(conversationId)}/automation`, { cache: "no-store", signal: controller.signal })
      .then(async (r) => { if (!r.ok) throw new Error(); return r.json(); }).then((value) => { if (!controller.signal.aborted) setData(value); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [conversationId, revision, pollRevision]);
  useEffect(() => {
    if (data?.codeRequest?.status !== "requesting") return;
    const timer = window.setInterval(() => setPollRevision((current) => current + 1), 10_000);
    return () => window.clearInterval(timer);
  }, [data?.codeRequest?.status]);
  return <div className="mt-2 border-t pt-2 text-[11px] leading-relaxed text-text-3">
    <p role="status">{failed ? "No se pudo consultar el estado del agente." : !data ? "Consultando estado…" : data.reason ? automationReasonLabel(data.reason) : "IA lista para nuevos mensajes elegibles"}</p>
    {data?.codeRequest && <p role="status" aria-live="polite" className={`mt-2 rounded-md border px-2.5 py-2 ${data.codeRequest.status === "sent" ? "border-success-soft bg-success-tint text-success-text" : data.codeRequest.status === "failed" ? "border-danger-soft bg-danger-tint text-danger-text" : "border-warning-soft bg-warning-tint text-warning-text"}`}>
      {netflixCodeRequestStatusText(data.codeRequest)}
      <time className="ml-1 opacity-80">{new Date(data.codeRequest.createdAt).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit" })}</time>
    </p>}
    {!!data?.events.length && <details className="mt-2"><summary className="cursor-pointer font-medium">Actividad de IA y control</summary>
      <ol className="mt-2 space-y-1.5">{data.events.map((event, index) => <li key={`${event.createdAt}-${index}`}>
        <span className="block">{automationReasonLabel(event.reason)}{event.actorId ? " · operador" : ""}</span>
        <time className="text-[10px]">{new Date(event.createdAt).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" })}</time>
      </li>)}</ol>
    </details>}
  </div>;
}
