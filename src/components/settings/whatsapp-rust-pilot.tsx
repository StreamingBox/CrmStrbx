"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { CheckCircle2, LoaderCircle, RefreshCw, Smartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Snapshot = {
  enabled: boolean;
  canControl: boolean;
  account: { id: string; label: string; phone: string };
  state: "disconnected" | "starting" | "qr" | "ready" | "auth_failure";
  qrDataUrl: string | null;
  error: string | null;
};

function apiErrorMessage(payload: unknown): string {
  if (typeof payload !== "object" || payload === null || !("error" in payload)) {
    return "No se pudo cambiar el estado.";
  }
  const value = payload.error;
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "message" in value && typeof value.message === "string") {
    return value.message;
  }
  return "No se pudo cambiar el estado.";
}

export function WhatsappRustLine() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/settings/whatsapp-rust", { cache: "no-store" }).catch(() => null);
    const data = await response?.json().catch(() => null) as Snapshot | null;
    if (response?.ok && data?.account) {
      setSnapshot(data);
      setError(data.error);
    } else {
      setError("No se pudo consultar la línea WhatsApp.");
    }
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!snapshot || !["starting", "qr"].includes(snapshot.state)) return;
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [snapshot, refresh]);

  async function operate(method: "POST" | "DELETE") {
    setBusy(true);
    setError(null);
    const response = await fetch("/api/settings/whatsapp-rust", {
      method,
      headers: { "Content-Type": "application/json" },
      ...(method === "POST" ? { body: "{}" } : {}),
    }).catch(() => null);
    const data = await response?.json().catch(() => null) as Snapshot | { error?: { message?: string } } | null;
    if (response?.ok && data && "account" in data) {
      setSnapshot(data);
      setError(data.error);
    } else {
      setError(data ? apiErrorMessage(data) : "No se pudo conectar con el servidor.");
    }
    setBusy(false);
  }

  const state = snapshot?.state;
  const isRunning = state === "starting" || state === "qr" || state === "ready";

  return (
    <Card className="mb-6 max-w-3xl">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2"><Smartphone className="h-5 w-5" /> Vincular sin Chromium</CardTitle>
          <CardDescription className="mt-2">
            +57 324 776 0836. Sus chats usan el flujo habitual del CRM y las respuestas salen por esta misma línea.
          </CardDescription>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {state === "ready" ? <Badge variant="success">Conectada</Badge> : null}
          {state === "starting" || state === "qr" ? <Badge variant="secondary">Esperando vinculación</Badge> : null}
          <Button type="button" variant="outline" size="sm" onClick={() => void refresh()} disabled={busy}>
            <RefreshCw className="mr-2 h-4 w-4" /> Actualizar
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md border border-success-soft bg-success-tint p-3 text-sm text-success-text">
          <div className="flex gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <p>Esta línea usa el flujo habitual del CRM: agente, saludos, avisos, códigos y recordatorios. Recibe y envía mensajes, grupos, archivos de hasta 16 MB, stickers, ubicaciones, contactos, reacciones y respuestas citadas.</p>
          </div>
        </div>
        {loading ? <p className="text-sm text-muted-foreground">Consultando el estado de la línea…</p> : null}
        {!loading && state === "ready" ? <p className="flex items-center gap-2 text-sm text-success"><CheckCircle2 className="h-4 w-4" /> La sesión de +57 324 776 0836 está lista para recibir y responder mensajes.</p> : null}
        {!loading && state === "qr" && snapshot?.qrDataUrl ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border p-4 text-center">
            <p className="font-medium">Escanea con el WhatsApp de +57 324 776 0836</p>
            <p className="text-sm text-muted-foreground">WhatsApp → Dispositivos vinculados → Vincular un dispositivo</p>
            <Image src={snapshot.qrDataUrl} alt="Código QR de vinculación WhatsApp" width={320} height={320} unoptimized className="h-80 w-80 rounded-md border bg-white p-2" />
          </div>
        ) : null}
        {!loading && state === "starting" ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="h-4 w-4 animate-spin" /> Preparando el código QR…</p> : null}
        {!loading && !isRunning && snapshot?.canControl ? <Button onClick={() => void operate("POST")} disabled={busy || !snapshot.enabled}>{busy ? "Conectando…" : state === "auth_failure" ? "Generar QR nuevo" : "Conectar esta línea"}</Button> : null}
        {isRunning && snapshot?.canControl ? <Button variant="outline" onClick={() => void operate("DELETE")} disabled={busy}>{busy ? "Desconectando…" : "Desconectar"}</Button> : null}
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      </CardContent>
    </Card>
  );
}
