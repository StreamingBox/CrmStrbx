"use client";
/* eslint-disable @next/next/no-img-element -- Vista previa blob local, efímera y sin optimización remota. */

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Headset, LoaderCircle, RefreshCw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { currentUser, login, StreamingBoxApiError } from "@/lib/streaming-box-sales/api";
import { createSupportTicket, listSupportTickets, replacementMessage, supportSubscriptionId, validateSupportEvidence, type SupportTicket } from "@/lib/streaming-box-support/api";

type Delivery = { status: string; message?: string };
type ChatSubscription = { id: number; platform: string; expiresOn: string };
function errorMessage(error: unknown) {
  return error instanceof StreamingBoxApiError ? error.message : "No se pudo completar la solicitud. Revisa la conexión.";
}

export function StreamingBoxSupportClient({ embedded = false, initialSubscriptionId = "", conversationId, contactName, onDelivered }: {
  embedded?: boolean; initialSubscriptionId?: string; conversationId?: string; contactName?: string;
  onDelivered?: () => void;
}) {
  const [phase, setPhase] = useState<"checking" | "signed-out" | "ready" | "forbidden">("checking");
  const [email, setEmail] = useState("cuentastrbx@gmail.com");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [subscriptionId, setSubscriptionId] = useState(initialSubscriptionId);
  const [subscriptions, setSubscriptions] = useState<ChatSubscription[]>([]);
  const [subscriptionLookup, setSubscriptionLookup] = useState<"loading" | "ready" | "error">(
    conversationId ? "loading" : "ready"
  );
  const manualSubscriptionId = useRef(false);
  const [observation, setObservation] = useState("");
  const [evidence, setEvidence] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [total, setTotal] = useState(0);
  const [openCount, setOpenCount] = useState(0);
  const [page, setPage] = useState(1);
  const [lookupId, setLookupId] = useState<number | undefined>(() => {
    try { return initialSubscriptionId ? supportSubscriptionId(initialSubscriptionId) : undefined; } catch { return undefined; }
  });
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [delivery, setDelivery] = useState<Record<number, Delivery>>({});
  const [created, setCreated] = useState<SupportTicket | null>(null);
  const activeRef = useRef(true);
  const busyRef = useRef(false);
  const loadRevision = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    activeRef.current = true;
    void currentUser().then((session) => {
      if (activeRef.current) setPhase(session.user.role.toLowerCase() === "admin" ? "ready" : "forbidden");
    }).catch((err: unknown) => {
      if (!activeRef.current) return;
      setPhase("signed-out");
      if (!(err instanceof StreamingBoxApiError && err.status === 401)) setError(errorMessage(err));
    });
    return () => { activeRef.current = false; };
  }, []);

  useEffect(() => {
    if (!conversationId) {
      setSubscriptionLookup("ready");
      return;
    }
    const controller = new AbortController();
    setSubscriptionLookup("loading");
    void fetch(`/api/conversations/${encodeURIComponent(conversationId)}/subscriptions`, {
      cache: "no-store",
      signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error("No se pudo consultar las cuentas del chat");
      return response.json() as Promise<{ subscriptions?: unknown }>;
    }).then((payload) => {
      if (controller.signal.aborted) return;
      const rows = Array.isArray(payload.subscriptions)
        ? payload.subscriptions.filter((row): row is ChatSubscription =>
            typeof row === "object" && row !== null &&
            Number.isSafeInteger((row as ChatSubscription).id) && (row as ChatSubscription).id > 0 &&
            typeof (row as ChatSubscription).platform === "string" &&
            typeof (row as ChatSubscription).expiresOn === "string"
          )
        : [];
      setSubscriptions(rows);
      if (!manualSubscriptionId.current) {
        if (rows.length === 1) {
          setSubscriptionId(String(rows[0]!.id));
          setLookupId(rows[0]!.id);
        }
        else if (rows.length > 1 && !rows.some((row) => String(row.id) === initialSubscriptionId)) {
          setSubscriptionId("");
          setLookupId(undefined);
        }
      }
      setSubscriptionLookup("ready");
    }).catch(() => {
      if (!controller.signal.aborted) setSubscriptionLookup("error");
    });
    return () => controller.abort();
  }, [conversationId, initialSubscriptionId]);

  useEffect(() => {
    if (!evidence) { setPreview(""); return; }
    const url = URL.createObjectURL(evidence);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [evidence]);

  const load = useCallback(async () => {
    // Sin un ID, el modal no muestra casos ajenos a la conversación.
    if (conversationId && !lookupId) { setTickets([]); setTotal(0); return; }
    const revision = ++loadRevision.current;
    setLoading(true);
    try {
      const result = await listSupportTickets(page, lookupId);
      if (!activeRef.current || revision !== loadRevision.current) return;
      setTickets(result.tickets); setTotal(result.total); setOpenCount(result.openCount);
      if (conversationId) {
        const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/support`, { cache: "no-store" });
        if (!response.ok) throw new StreamingBoxApiError("No se pudo consultar el estado de las entregas del chat.");
        const saved = await response.json() as { tickets: Array<{ ticketId: number; status: string }> };
        if (activeRef.current && revision === loadRevision.current) {
          setDelivery((current) => {
            const next = { ...current };
            for (const row of saved.tickets) next[row.ticketId] = { ...next[row.ticketId], status: row.status };
            return next;
          });
        }
      }
    } catch (err) {
      if (activeRef.current && revision === loadRevision.current) {
        setError(errorMessage(err));
        if (err instanceof StreamingBoxApiError && err.status === 401) setPhase("signed-out");
      }
    } finally {
      if (activeRef.current && revision === loadRevision.current) setLoading(false);
    }
  }, [conversationId, lookupId, page]);
  useEffect(() => { if (phase === "ready") void load(); }, [load, phase]);

  async function registerOrDeliver(ticket: SupportTicket, action: "register" | "deliver") {
    if (!conversationId) return;
    if (action === "deliver") setDelivery((current) => ({ ...current, [ticket.id]: { status: "sending" } }));
    const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/support`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, ticket: {
        id: ticket.id, subscriptionId: ticket.subscriptionId, status: ticket.status,
        resolutionType: ticket.resolutionType, resolutionMessage: action === "deliver" ? ticket.resolutionMessage : "",
        newAccountId: ticket.newAccountId,
      } }),
    }).catch(() => null);
    const payload = await response?.json().catch(() => null) as { status?: string; error?: { code?: string; message?: string } } | null;
    if (!response?.ok) {
      const message = payload?.error?.message || "No se pudo confirmar la entrega. Revisa el chat antes de repetir; el reporte ya fue creado.";
      const status = payload?.error?.code === "delivery_failed" ? "failed" : "needs_review";
      if (activeRef.current) setDelivery((current) => ({ ...current, [ticket.id]: { status, message } }));
      throw new StreamingBoxApiError(message);
    }
    if (activeRef.current) setDelivery((current) => ({ ...current, [ticket.id]: { status: payload?.status || "registered" } }));
    if (action === "deliver") {
      try { onDelivered?.(); } catch { /* El mensaje ya fue enviado. */ }
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busyRef.current || uncertain) return;
    setError(""); setSuccess("");
    if (!evidence) { setError("Adjunta una foto donde se vea el error."); return; }
    let id: number;
    try {
      id = supportSubscriptionId(subscriptionId);
      validateSupportEvidence(evidence);
      if (observation.trim().length < 10 || observation.trim().length > 2000) throw new StreamingBoxApiError("Describe el problema con entre 10 y 2000 caracteres.");
    } catch (err) { setError(errorMessage(err)); return; }
    busyRef.current = true; setSending(true);
    let confirmed = false;
    try {
      const result = await createSupportTicket(String(id), observation, evidence);
      if (!result.ok || !result.ticket?.id) throw new StreamingBoxApiError("La API no confirmó el reporte. Consulta el seguimiento antes de repetir.");
      confirmed = true;
      if (activeRef.current) {
        setCreated(result.ticket); setLookupId(id); setPage(1);
        setTickets((current) => [result.ticket, ...current.filter((ticket) => ticket.id !== result.ticket.id)].slice(0, 5));
        setTotal((current) => current + 1);
        if (result.ticket.status !== "resolved") setOpenCount((current) => current + 1);
        setEvidence(null); setObservation("");
        if (fileInput.current) fileInput.current.value = "";
        setSuccess(result.autoNoStock ? `Caso ${result.ticket.ticketCode} creado. No hay stock para el reemplazo automático; queda en revisión.`
          : `Caso ${result.ticket.ticketCode} creado${result.autoResolved ? " y resuelto por la API" : "; pendiente de revisión"}.`);
      }
      // No depende de que el operador siga en el mismo chat al terminar la API.
      if (conversationId) {
        await registerOrDeliver(result.ticket, "register");
        if (replacementMessage(result.ticket)) await registerOrDeliver(result.ticket, "deliver");
      }
    } catch (err) {
      if (activeRef.current) {
        setError(errorMessage(err));
        if (err instanceof StreamingBoxApiError && err.status === 401) setPhase("signed-out");
        if (!confirmed && (!(err instanceof StreamingBoxApiError) || err.status === null || err.status >= 500)) setUncertain(true);
      }
    } finally {
      busyRef.current = false;
      if (activeRef.current) setSending(false);
    }
  }

  async function signIn(event: React.FormEvent) {
    event.preventDefault(); setAuthBusy(true); setError("");
    const secret = password; setPassword("");
    try {
      await login(email.trim(), secret);
      const session = await currentUser();
      setPhase(session.user.role.toLowerCase() === "admin" ? "ready" : "forbidden");
    } catch (err) { setError(errorMessage(err)); } finally { setAuthBusy(false); }
  }

  const visibleTickets = created && page === 1 && !tickets.some((ticket) => ticket.id === created.id)
    ? [created, ...tickets].slice(0, 5) : tickets;
  const pages = Math.max(1, Math.ceil(total / 5));
  return <main className={embedded ? "min-w-0 w-full" : "h-full w-full min-w-0 overflow-x-hidden overflow-y-auto"}>
    <div className={embedded ? "min-w-0 space-y-5" : "mx-auto max-w-6xl space-y-5 px-3 py-4 sm:p-6 lg:p-8"}>
      {!embedded && <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><Headset className="h-7 w-7 text-brand-ink" aria-hidden /><div><h1 className="text-xl font-bold">Soporte de cuentas</h1><p className="text-sm text-text-3">Reporta una novedad y consulta el resultado de la gestión.</p></div></div>
        {phase === "ready" && <span className="rounded-full bg-brand-tint px-3 py-1 text-sm">{openCount} pendientes</span>}
      </header>}
      {error && <p role="alert" className="flex gap-2 rounded-xl border border-danger-soft bg-danger-tint p-3 text-sm text-danger-text"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />{error}</p>}
      {success && <p role="status" className="rounded-xl border border-success-soft bg-success-tint p-3 text-sm text-success-text">{success}</p>}
      {phase === "checking" && <p role="status" className="flex items-center gap-2 p-4 text-sm"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />Comprobando sesión de Streaming Box…</p>}
      {phase === "signed-out" && <form onSubmit={(event) => void signIn(event)} className="mx-auto max-w-md space-y-4 rounded-xl border p-4">
        <h2 className="font-semibold">Conecta tu cuenta admin de Streaming Box</h2>
        <label className="block text-sm">Correo<Input type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label className="block text-sm">Contraseña<Input type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <Button type="submit" disabled={authBusy}>{authBusy ? "Conectando…" : "Iniciar sesión"}</Button>
      </form>}
      {phase === "forbidden" && <p role="alert">Necesitas una cuenta administradora de Streaming Box para gestionar soporte.</p>}
      {phase === "ready" && <>
        <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-xl border bg-surface p-3 sm:p-5">
          <h2 className="font-semibold">Cuéntanos qué sucede</h2>
          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            <div className="min-w-0 space-y-4">
              {conversationId && subscriptions.length > 0 && (
                <label className="block space-y-1.5 text-sm font-medium">
                  Cuentas de esta conversación
                  <select
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                    value={subscriptions.some((subscription) => String(subscription.id) === subscriptionId) ? subscriptionId : ""}
                    onChange={(event) => {
                      manualSubscriptionId.current = false;
                      const id = event.target.value;
                      setSubscriptionId(id);
                      setLookupId(id ? Number(id) : undefined);
                      setCreated(null);
                      setPage(1);
                    }}
                    disabled={sending}
                  >
                    <option value="">Elige la cuenta que requiere soporte</option>
                    {subscriptions.map((subscription) => (
                      <option key={subscription.id} value={subscription.id}>
                        {subscription.platform} · ID {subscription.id} · vence {subscription.expiresOn}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block text-sm font-medium">
                ID de la cuenta
                <Input
                  value={subscriptionId}
                  onChange={(event) => {
                    manualSubscriptionId.current = true;
                    setSubscriptionId(event.target.value);
                  }}
                  inputMode="numeric"
                  placeholder="Ej. 8147"
                  required
                  disabled={sending}
                />
              </label>
              {conversationId && subscriptionLookup === "loading" ? (
                <p className="text-xs text-text-3">Buscando las cuentas activas vinculadas a este chat…</p>
              ) : conversationId && subscriptionLookup === "error" ? (
                <p className="text-xs text-warning-text">No se pudieron identificar las cuentas del chat. Escribe el ID manualmente.</p>
              ) : conversationId && subscriptions.length === 1 ? (
                <p className="text-xs text-text-3">Cuenta identificada: {subscriptions[0]!.platform} · ID {subscriptions[0]!.id}. Puedes cambiar el ID manualmente.</p>
              ) : conversationId && subscriptions.length > 1 ? (
                <p className="text-xs text-text-3">Selecciona la cuenta del reporte o escribe su ID manualmente.</p>
              ) : conversationId && !subscriptionId ? (
                <p className="text-xs text-text-3">No encontramos una cuenta activa vinculada al chat. Ingresa el ID manualmente; la API validará si puede recibir soporte.</p>
              ) : (
                <p className="text-xs text-text-3">Usa el número junto a «ID» en la entrega. La API valida que la cuenta esté activa y la garantía aplique.</p>
              )}
              <label className="block text-sm font-medium">¿Qué problema presenta?<textarea className="mt-1 min-h-36 w-full rounded-xl border bg-background p-3 text-sm" value={observation} onChange={(event) => setObservation(event.target.value)} minLength={10} maxLength={2000} required disabled={sending} placeholder="Describe el error, desde cuándo ocurre y qué intentaste hacer." /></label>
              <p className="text-xs text-text-3">{observation.length}/2000</p>
            </div>
            <div className="min-w-0 space-y-3">
              <label className="block text-sm font-medium">Foto del error<input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" disabled={sending} className="mt-2 block w-full min-w-0 text-sm file:mr-2 file:rounded-lg file:border file:bg-subtle file:p-2 file:text-foreground" onChange={(event) => {
                const file = event.target.files?.[0]; if (!file) { setEvidence(null); return; }
                try { validateSupportEvidence(file); setEvidence(file); setError(""); } catch (err) { setEvidence(null); event.target.value = ""; setError(errorMessage(err)); }
              }} /></label>
              <p className="text-xs text-text-3">JPG, PNG o WEBP. Máximo 6 MB.</p>
              {preview && <div className="space-y-2"><img src={preview} alt="Foto del error que se adjuntará al reporte" className="max-h-52 max-w-full rounded-lg object-contain" /><Button type="button" size="sm" variant="outline" disabled={sending} onClick={() => { setEvidence(null); if (fileInput.current) fileInput.current.value = ""; }}>Quitar foto</Button></div>}
              {conversationId && <p className="rounded-lg border bg-subtle p-3 text-sm">Si la API reemplaza la cuenta, sus datos se enviarán automáticamente a <strong>{contactName || "este chat"}</strong>, por la línea de esta conversación.</p>}
            </div>
          </div>
          {uncertain && <p className="text-sm text-danger-text">El resultado del reporte no está confirmado. Actualiza el seguimiento antes de crear otra solicitud.</p>}
          <Button type="submit" disabled={sending || uncertain || !evidence} className="w-full sm:w-auto"><Send className="mr-2 h-4 w-4" aria-hidden />{sending ? "Enviando y consultando resultado…" : "Enviar solicitud"}</Button>
        </form>
        <section className="min-w-0 space-y-3 rounded-xl border p-3 sm:p-5" aria-label="Seguimiento de soporte">
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Seguimiento de solicitudes</h2><Button type="button" variant="outline" size="sm" disabled={loading || sending} onClick={() => { setError(""); void load(); }}><RefreshCw className="mr-2 h-4 w-4" aria-hidden />Actualizar</Button></div>
          <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); try { setLookupId(subscriptionId.trim() ? supportSubscriptionId(subscriptionId) : undefined); setCreated(null); setPage(1); setError(""); } catch (err) { setError(errorMessage(err)); } }}><Button type="submit" variant="outline" size="sm" disabled={sending}>Consultar el ID del formulario</Button>{!conversationId && lookupId && <Button type="button" variant="ghost" size="sm" onClick={() => { setLookupId(undefined); setCreated(null); setPage(1); }}>Ver todas mis solicitudes</Button>}</form>
          {loading ? <p role="status" className="text-sm">Consultando solicitudes…</p> : visibleTickets.length === 0 ? <p className="text-sm text-text-3">{conversationId && !lookupId ? "Ingresa el ID para consultar sus reportes." : "No hay solicitudes para esta consulta."}</p> : visibleTickets.map((ticket) => {
            const state = delivery[ticket.id];
            const locked = ["sent", "sending", "needs_review"].includes(state?.status || "");
            return <article key={ticket.id} className="min-w-0 space-y-3 rounded-xl border bg-surface p-3 sm:p-4">
              <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{ticket.ticketCode} · ID {ticket.subscriptionId}</h3><span className="text-sm text-brand-ink">{ticket.status === "resolved" ? "Resuelto" : ticket.status === "in_progress" ? "En revisión" : "Pendiente"}</span></div>
              <p className="text-sm">{ticket.platformName}</p><p className="whitespace-pre-wrap break-words text-sm text-text-3">{ticket.observation}</p>
              {ticket.resolutionMessage && <details><summary className="cursor-pointer text-sm font-medium">Ver respuesta de soporte</summary><p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-subtle p-3 text-sm">{ticket.resolutionMessage}</p></details>}
              {state?.status === "sent" && <p role="status" className="flex items-center gap-2 text-sm text-success-text"><CheckCircle2 className="h-4 w-4" aria-hidden />Reemplazo enviado a este chat.</p>}
              {state?.message && <p role="alert" className="text-sm text-danger-text">{state.message}</p>}
              {["needs_review", "sending"].includes(state?.status || "") && !state?.message && <p className="text-sm text-text-3">Envío en curso o sin confirmar. Revisa el historial antes de reenviar.</p>}
              {conversationId && replacementMessage(ticket) && state?.status !== "sent" && <Button type="button" size="sm" disabled={locked || sending} onClick={() => {
                if (busyRef.current) return;
                busyRef.current = true; setSending(true); setError("");
                void registerOrDeliver(ticket, "deliver").catch((err: unknown) => setError(errorMessage(err))).finally(() => { busyRef.current = false; setSending(false); });
              }}><Send className="mr-2 h-4 w-4" aria-hidden />Enviar reemplazo a {contactName || "este chat"}</Button>}
            </article>;
          })}
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>Página {page} de {pages} · {total} solicitudes</span><div className="flex gap-2"><Button type="button" size="sm" variant="outline" disabled={page <= 1 || loading || sending} onClick={() => setPage((value) => value - 1)}>Anterior</Button><Button type="button" size="sm" variant="outline" disabled={page >= pages || loading || sending} onClick={() => setPage((value) => value + 1)}>Siguiente</Button></div></div>
        </section>
      </>}
    </div>
  </main>;
}
