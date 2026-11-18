"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, LoaderCircle, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Settings = { configured: boolean; enabled: boolean; email: string | null };

async function readError(response: Response): Promise<string> {
  const data = await response.json().catch(() => null) as { error?: { message?: string } } | null;
  return data?.error?.message || "No se pudo guardar la configuración.";
}

export function StreamingBoxCodeAutomationSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    try {
      const response = await fetch("/api/settings/streaming-box-code-automation", { cache: "no-store" });
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json() as Settings;
      setSettings(data);
      setEmail(data.email ?? "");
      setEnabled(data.enabled);
      setError("");
    } catch {
      setError("No se pudo cargar la configuración de códigos. Recarga para intentarlo de nuevo.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function save() {
    setBusy(true);
    setError("");
    setSaved(false);
    const payload: { email?: string; password?: string; enabled: boolean } = { enabled };
    if (email.trim()) payload.email = email.trim();
    if (password) payload.password = password;
    try {
      const response = await fetch("/api/settings/streaming-box-code-automation", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const data = await response.json() as Settings;
      setSettings(data);
      setEmail(data.email ?? "");
      setEnabled(data.enabled);
      setPassword("");
      setSaved(true);
    } catch {
      setError("No hubo respuesta del CRM. Revisa la conexión e inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/settings/streaming-box-code-automation", { method: "DELETE" });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setSettings({ configured: false, enabled: false, email: null });
      setEmail("");
      setPassword("");
      setEnabled(false);
      setSaved(false);
    } catch {
      setError("No hubo respuesta del CRM. Revisa la conexión e inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <section className="mb-4 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground" aria-live="polite"><LoaderCircle className="mr-2 inline h-4 w-4 motion-reduce:animate-none motion-safe:animate-spin" aria-hidden />Cargando configuración de códigos…</section>;
  if (!settings) return <section className="mb-4 rounded-xl border border-border bg-card p-4" aria-labelledby="auto-netflix-code-title">
    <h2 id="auto-netflix-code-title" className="text-sm font-semibold">Automatizar códigos de Netflix</h2>
    <p role="alert" className="mt-2 text-xs text-danger-text">{error || "No se pudo cargar la configuración."}</p>
    <Button type="button" size="sm" variant="outline" className="mt-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => { setLoading(true); void refresh(); }}>Reintentar</Button>
  </section>;
  const emailChanged = settings.configured && email.trim().toLowerCase() !== (settings.email ?? "").toLowerCase();
  const missingCredentials = !settings.configured && (!email.trim() || !password);
  const missingReauthentication = emailChanged && !password;

  return (
    <section className="mb-4 rounded-xl border border-border bg-card p-4" aria-labelledby="auto-netflix-code-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="auto-netflix-code-title" className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="h-4 w-4 text-brand-ink" aria-hidden /> Automatizar códigos de Netflix
          </h2>
          <p className="mt-1 max-w-3xl text-xs text-muted-foreground">
            Cuando el cliente escriba “CÓDIGO” después de que se le haya indicado, el agente consultará la única suscripción Netflix vigente de ese chat y enviará el código por el mismo WhatsApp. El historial del chat conserva el mensaje; los dígitos se ocultan al construir el contexto de la IA.
          </p>
        </div>
        {settings.configured && <span className={`rounded-full px-2.5 py-1 text-xs ${settings.enabled ? "bg-success-tint text-success-text" : "bg-muted text-muted-foreground"}`}>
          {settings.enabled ? "Activa" : "Pausada"}
        </span>}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs font-medium">Correo de administrador de Streaming Box
          <Input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="admin@…" disabled={busy} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        </label>
        <label className="space-y-1 text-xs font-medium">{settings.configured ? "Contraseña (déjala vacía para conservarla)" : "Contraseña de administrador"}
          <Input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} disabled={busy} className="mt-0.5 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          <span>Permitir que el agente consulte y envíe códigos Netflix automáticamente.</span>
        </label>
        <div className="flex items-center gap-2">
          {settings.configured && <Button type="button" size="sm" variant="outline" disabled={busy} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => void disconnect()}>
            <Trash2 className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Desconectar
          </Button>}
          <Button type="button" size="sm" disabled={busy || missingCredentials || missingReauthentication} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => void save()}>
            {busy ? <><LoaderCircle className="mr-1.5 h-3.5 w-3.5 motion-reduce:animate-none motion-safe:animate-spin" aria-hidden />Guardando…</> : "Guardar conexión"}
          </Button>
        </div>
      </div>

      {missingReauthentication && <p className="mt-2 text-xs text-muted-foreground">Para cambiar el correo, ingresa también la contraseña de esa cuenta administradora.</p>}

      <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> La contraseña se cifra en el CRM y se usa para abrir una sesión temporal al consultar códigos. Debe ser una cuenta administradora; puedes pausarla o borrarla aquí.
      </p>
      {error && <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-danger-soft bg-danger-tint p-2.5 text-xs text-danger-text"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{error}</p>}
      {saved && <p role="status" className="mt-3 flex items-center gap-2 text-xs text-success-text"><CheckCircle2 className="h-4 w-4" aria-hidden />Conexión validada y guardada.</p>}
    </section>
  );
}
