"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, CloudDownload, Copy, Link2, LoaderCircle, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Connection = {
  status: "connected" | "error";
  accountEmail: string;
  lastSyncAt: string | null;
} | null;

type Counts = {
  pending: number;
  synced: number;
  skipped: number;
  error: number;
  total: number;
  latestError: string | null;
};

type StatusResponse = { connection: Connection; counts: Counts };

const EMPTY_COUNTS: Counts = {
  pending: 0,
  synced: 0,
  skipped: 0,
  error: 0,
  total: 0,
  latestError: null,
};

function errorFromResponse(data: unknown): string {
  if (typeof data === "object" && data !== null && "error" in data) {
    const error = (data as { error?: { message?: string } }).error;
    if (error?.message) return error.message;
  }
  return "No se pudo completar la operación. Intenta de nuevo.";
}

function formatDate(value: string | null): string {
  if (!value) return "Aún no hay sincronizaciones";
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function GoogleContactsSync({ redirectUri }: { redirectUri: string }) {
  const [connection, setConnection] = useState<Connection>(null);
  const [counts, setCounts] = useState<Counts>(EMPTY_COUNTS);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");

  const refresh = useCallback(async () => {
    const response = await fetch("/api/google-contacts", { cache: "no-store" }).catch(() => null);
    if (!response?.ok) {
      setProblem("No se pudo consultar el estado de Google Contacts.");
      setLoading(false);
      return;
    }
    const data = (await response.json()) as StatusResponse;
    setConnection(data.connection);
    setCounts(data.counts);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    const query = new URLSearchParams(window.location.search);
    const result = query.get("googleContacts");
    if (result === "connected") setMessage("Google Contacts quedó conectado.");
    if (result === "denied") setProblem("Se canceló el permiso de Google; no se conectó la cuenta.");
    if (result === "error") setProblem("Google no pudo completar la conexión. Revisa el OAuth Client y vuelve a intentar.");
    if (result) {
      query.delete("googleContacts");
      const suffix = query.size ? `?${query}` : "";
      window.history.replaceState(null, "", `${window.location.pathname}${suffix}${window.location.hash}`);
    }
  }, [refresh]);

  useEffect(() => {
    if (!connection || counts.pending === 0) return;
    const timer = window.setInterval(() => void refresh(), 4_000);
    return () => window.clearInterval(timer);
  }, [connection, counts.pending, refresh]);

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    setMessage("");
    try {
      const response = await fetch("/api/google-contacts/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId, clientSecret }),
      });
      const data = (await response.json().catch(() => null)) as
        | { authorizationUrl?: string; error?: { message?: string } }
        | null;
      if (!response.ok || !data?.authorizationUrl) throw new Error(errorFromResponse(data));
      setClientSecret("");
      window.location.assign(data.authorizationUrl);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "No se pudo iniciar la conexión.");
      setBusy(false);
    }
  }

  async function synchronize() {
    setBusy(true);
    setProblem("");
    setMessage("");
    try {
      const response = await fetch("/api/google-contacts/sync", { method: "POST" });
      const data = (await response.json().catch(() => null)) as
        | { queued?: number; error?: { message?: string } }
        | null;
      if (!response.ok) throw new Error(errorFromResponse(data));
      setMessage(`Sincronización iniciada: ${data?.queued ?? 0} contacto(s) en revisión.`);
      await refresh();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "No se pudo iniciar la sincronización.");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!window.confirm("¿Desconectar Google Contacts? No se borrarán los contactos que ya están en Google.")) return;
    setBusy(true);
    setProblem("");
    try {
      const response = await fetch("/api/google-contacts/disconnect", { method: "DELETE" });
      if (!response.ok) throw new Error("No se pudo desconectar Google Contacts.");
      setConnection(null);
      setCounts(EMPTY_COUNTS);
      setMessage("Cuenta desconectada. Los contactos ya creados en Google se conservaron.");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "No se pudo desconectar la cuenta.");
    } finally {
      setBusy(false);
    }
  }

  async function copyRedirectUri() {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setMessage("URI de redirección copiada.");
    } catch {
      setProblem("No se pudo copiar automáticamente; selecciona y copia la URI.");
    }
  }

  return (
    <section className="mb-5 rounded-xl border border-border-strong bg-card p-4 sm:p-5" aria-labelledby="google-contacts-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="google-contacts-title" className="flex items-center gap-2 text-base font-bold">
            <CloudDownload className="h-4 w-4" /> Sincronización automática con Google Contacts
          </h3>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Los contactos individuales nuevos o modificados se sincronizan automáticamente cada hora. Solo reciben consecutivo cuando Google confirma la migración; los grupos y contactos omitidos no ocupan número.
          </p>
        </div>
        {connection?.status === "connected" && (
          <Button size="sm" variant="secondary" onClick={() => void synchronize()} disabled={busy}>
            {busy ? <LoaderCircle className="mr-1.5 h-4 w-4 animate-spin" /> : <CloudDownload className="mr-1.5 h-4 w-4" />}
            Sincronizar ahora
          </Button>
        )}
      </div>

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Consultando conexión…</p>
      ) : connection?.status === "connected" ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
          <div className="flex items-start gap-2">
            <Check className="mt-0.5 h-4 w-4 text-emerald-500" />
            <div>
              <p className="text-sm font-semibold">Conectado como {connection.accountEmail}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {counts.pending} pendientes · {counts.synced} sincronizados · {counts.skipped} omitidos · {counts.error} con error
                <span className="mx-1.5">·</span>{formatDate(connection.lastSyncAt)}
              </p>
              {counts.latestError && counts.error > 0 && (
                <p className="mt-1 text-xs text-amber-600">Último detalle: {counts.latestError}</p>
              )}
            </div>
          </div>
          <Button size="sm" variant="ghost" onClick={() => void disconnect()} disabled={busy}>
            <Unlink className="mr-1.5 h-4 w-4" /> Desconectar
          </Button>
        </div>
      ) : (
        <form onSubmit={connect} className="mt-4 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <p className="text-sm font-semibold">Conecta tu cuenta con OAuth</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Necesitas un ID y un secreto de cliente OAuth tipo Aplicación web; no uses aquí la API key de Gemini. Los secretos se guardan cifrados en la base de datos.
            </p>
          </div>
          <label className="grid gap-1 text-xs font-medium">
            OAuth Client ID
            <Input required autoComplete="off" value={clientId} onChange={(event) => setClientId(event.target.value)} placeholder="…apps.googleusercontent.com" />
          </label>
          <label className="grid gap-1 text-xs font-medium">
            OAuth Client Secret
            <Input required type="password" autoComplete="new-password" value={clientSecret} onChange={(event) => setClientSecret(event.target.value)} placeholder="Secreto del cliente web" />
          </label>
          <div className="sm:col-span-2 rounded-md bg-muted/40 p-3">
            <p className="mb-1 text-xs font-semibold">URI de redirección autorizada</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 break-all text-xs">{redirectUri}</code>
              <Button type="button" size="sm" variant="secondary" onClick={() => void copyRedirectUri()} aria-label="Copiar URI">
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={busy || !clientId.trim() || !clientSecret.trim()}>
              {busy ? <LoaderCircle className="mr-1.5 h-4 w-4 animate-spin" /> : <Link2 className="mr-1.5 h-4 w-4" />}
              Autorizar con Google
            </Button>
            {connection?.status === "error" && <span className="text-xs text-amber-600">La autorización anterior venció o fue revocada; vuelve a conectar.</span>}
          </div>
        </form>
      )}

      {message && <p role="status" className="mt-3 text-sm text-emerald-600">{message}</p>}
      {problem && <p role="alert" className="mt-3 text-sm text-destructive">{problem}</p>}
    </section>
  );
}
