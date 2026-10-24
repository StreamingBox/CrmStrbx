"use client";
import { useEffect, useRef, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { whatsappHistoryNotice, type WhatsappHistoryState } from "@/lib/whatsapp-history";

type Sync = { state: string; messagesChecked: number; error?: string | null; historyState?: WhatsappHistoryState };
export function ConversationSyncButton({ conversationId, onSynced }: {
  conversationId: string; onSynced: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => requestRef.current?.abort(), []);
  async function synchronize() {
    if (busy) return;
    const controller = new AbortController(); requestRef.current = controller;
    setBusy(true); setNotice("");
    try {
      const read = async (method: "GET" | "POST") => {
        const response = await fetch(`/api/conversations/${conversationId}/sync`, { method, signal: controller.signal, cache: "no-store" });
        const body = await response.json() as { sync?: Sync; error?: { message?: string } };
        if (!response.ok || !body.sync) throw new Error(body.error?.message ?? "No se pudo actualizar el chat");
        if (!controller.signal.aborted && body.sync.state === "running") {
          setNotice(`Buscando mensajes anteriores… ${body.sync.messagesChecked} disponibles.`);
        }
        return body.sync;
      };
      let sync = await read("POST");
      for (let attempt = 0; sync.state === "running" && attempt < 60; attempt++) {
        await new Promise<void>((resolve, reject) => {
          const abort = () => { clearTimeout(timer); reject(new DOMException("Cancelado", "AbortError")); };
          const timer = setTimeout(() => { controller.signal.removeEventListener("abort", abort); resolve(); }, 1000);
          controller.signal.addEventListener("abort", abort, { once: true });
          if (controller.signal.aborted) abort();
        });
        sync = await read("GET");
      }
      await onSynced();
      if (controller.signal.aborted) return;
      setNotice(sync.state === "completed" ? whatsappHistoryNotice(sync.messagesChecked, sync.historyState)
        : sync.state === "running" ? "La sincronización continúa en el servidor; puedes seguir atendiendo."
        : sync.error ?? "No se pudo completar la sincronización de este chat");
    } catch (error) {
      if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : "No se pudo actualizar el chat");
    } finally { if (!controller.signal.aborted) setBusy(false); }
  }
  return <div className="relative shrink-0">
    <Button type="button" variant="outline" size="sm" onClick={() => void synchronize()} disabled={busy}
      aria-label="Actualizar esta conversación desde WhatsApp" title="Actualizar esta conversación desde WhatsApp" className="px-2.5">
      <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} aria-hidden />
      <span className="hidden lg:inline">{busy ? "Actualizando…" : "Actualizar chat"}</span>
    </Button>
    {notice && <div role="status" className="absolute right-0 top-[calc(100%+0.5rem)] z-40 flex w-[min(19rem,calc(100vw-2rem))] gap-2 rounded-lg border bg-background p-3 text-xs shadow-lg">
      <span>{notice}</span><button type="button" aria-label="Cerrar aviso de sincronización" onClick={() => setNotice("")}><X className="h-4 w-4" /></button>
    </div>}
  </div>;
}
