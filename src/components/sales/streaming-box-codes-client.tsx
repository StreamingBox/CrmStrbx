"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Clipboard,
  Copy,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StreamingBoxCodeAutomationSettings } from "@/components/sales/streaming-box-code-automation-settings";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  currentUser,
  getPlatforms,
  login,
  logout,
  StreamingBoxApiError,
} from "@/lib/streaming-box-sales/api";
import {
  requestStreamingBoxCode,
  withStreamingBoxCodeLock,
  type StreamingBoxCodeAction,
  type StreamingBoxCodeResult,
} from "@/lib/streaming-box-codes/api";

type AuthPhase = "checking" | "signed-out" | "ready" | "forbidden";

type CodePlatform = { slug: string; label: string; icon: string };

const DEFAULT_CODE_PLATFORMS: CodePlatform[] = [
  { slug: "chat-gpt-cuenta-personal-solo-un-dispositivo", label: "ChatGPT Cuenta Personal", icon: "🤖" },
  { slug: "spotify", label: "Spotify", icon: "🎵" },
  { slug: "netflix", label: "Netflix", icon: "🎬" },
  { slug: "prime", label: "Prime Video", icon: "📦" },
  { slug: "disney", label: "Disney+", icon: "✨" },
  { slug: "youtube-premium-totp", label: "YouTube", icon: "▶" },
];

function normalizedPlatformName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function codePlatformSlug(name: string, providerSlug?: string) {
  const normalizedName = normalizedPlatformName(name);
  const known = DEFAULT_CODE_PLATFORMS.find((platform) => {
    const normalizedLabel = normalizedPlatformName(platform.label);
    return normalizedName === normalizedLabel || normalizedName.startsWith(normalizedLabel);
  });
  if (known) return known.slug;
  if (providerSlug && /^[a-z0-9-]+$/i.test(providerSlug)) return providerSlug.toLowerCase();
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function platformForSubscription(name: string, platforms: CodePlatform[]) {
  const normalizedName = normalizedPlatformName(name);
  const exact = platforms.filter((platform) => normalizedPlatformName(platform.label) === normalizedName);
  if (exact.length === 1) return exact[0];
  const matches = platforms.filter((platform) => normalizedName.startsWith(normalizedPlatformName(platform.label)));
  return matches.length === 1 ? matches[0] : null;
}

function apiMessage(error: unknown) {
  if (error instanceof StreamingBoxApiError) return error.message;
  return "No se pudo completar la solicitud. Revisa la conexión con Streaming Box.";
}

function safeNetflixApprovalUrl(rawUrl: string | undefined) {
  try {
    const url = new URL(String(rawUrl || ""));
    const action = String(url.searchParams.get("action") || "").trim().toLowerCase();
    const rejected = ["reject", "rejected", "deny", "denied", "cancel", "cancelled", "rechazar"].includes(action);
    if (
      url.protocol !== "https:" ||
      !["netflix.com", "www.netflix.com"].includes(url.hostname.toLowerCase()) ||
      url.pathname.toLowerCase() !== "/ilum" ||
      !url.searchParams.get("code")?.trim() ||
      rejected
    ) return "";
    url.hash = "";
    return url.toString();
  } catch {
    return "";
  }
}

export function StreamingBoxCodesClient({
  embedded = false,
  initialSubscriptionId = "",
  conversationId,
  onCodeSent,
  onRequestBusyChange,
}: {
  /** Vista reutilizable dentro del chat de soporte. */
  embedded?: boolean;
  /** ID detectado en los últimos mensajes del chat, editable por el operador. */
  initialSubscriptionId?: string;
  /** Si se abre desde soporte, envía automáticamente el código a este chat. */
  conversationId?: string;
  /** Actualiza el hilo después de que el envío queda guardado. */
  onCodeSent?: () => void | Promise<void>;
  /** Permite minimizar el panel sin cancelar la solicitud en curso. */
  onRequestBusyChange?: (busy: boolean) => void;
}) {
  const [authPhase, setAuthPhase] = useState<AuthPhase>("checking");
  const [accountEmail, setAccountEmail] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [subscriptionId, setSubscriptionId] = useState(initialSubscriptionId);
  const [selectedPlatform, setSelectedPlatform] = useState<string>("");
  const [codePlatforms, setCodePlatforms] = useState<CodePlatform[]>(DEFAULT_CODE_PLATFORMS);
  const [codePlatformsLoading, setCodePlatformsLoading] = useState(false);
  const [requestBusy, setRequestBusy] = useState(false);
  const requestInFlight = useRef(false);
  const [result, setResult] = useState<StreamingBoxCodeResult | null>(null);
  const [requestError, setRequestError] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [manualCodeError, setManualCodeError] = useState("");
  const [deliveryState, setDeliveryState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [deliveryError, setDeliveryError] = useState("");
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [subscriptions, setSubscriptions] = useState<Array<{ id: number; platform: string; expiresOn: string }>>([]);
  const [subscriptionConfirmed, setSubscriptionConfirmed] = useState(false);
  useEffect(() => {
    if (authPhase !== "ready") return;
    let active = true;
    setCodePlatformsLoading(true);
    void getPlatforms().then((rows) => {
      const platforms = rows
        .filter((platform) => !["false", "0", "inactive"].includes(String(platform.is_active ?? "true").toLowerCase()) && platform.status?.toLowerCase() !== "inactive")
        .map((platform) => {
          const slug = codePlatformSlug(platform.name, platform.slug);
          return {
            slug,
            label: platform.name,
            icon: DEFAULT_CODE_PLATFORMS.find((item) => item.slug === slug)?.icon || "🔑",
          };
        })
        .filter((platform, index, all) => Boolean(platform.slug && platform.label) && all.findIndex((item) => item.slug === platform.slug) === index);
      if (active && platforms.length) setCodePlatforms(platforms);
    }).catch(() => undefined).finally(() => { if (active) setCodePlatformsLoading(false); });
    return () => { active = false; };
  }, [authPhase]);
  useEffect(() => {
    if (!conversationId) return;
    const controller = new AbortController();
    void fetch(`/api/conversations/${encodeURIComponent(conversationId)}/subscriptions`, { cache: "no-store", signal: controller.signal })
      .then(async (r) => r.ok ? r.json() : null).then((data) => {
        if (!Array.isArray(data?.subscriptions) || controller.signal.aborted) return;
        setSubscriptions(data.subscriptions);
        if (data.subscriptions.length === 1 && !initialSubscriptionId) setSubscriptionId(String(data.subscriptions[0].id));
      }).catch(() => undefined);
    return () => controller.abort();
  }, [conversationId, initialSubscriptionId]);
  const needsSubscriptionChoice = subscriptions.length > 1 && !subscriptionConfirmed;

  const selected = useMemo(
    () => codePlatforms.find((platform) => platform.slug === selectedPlatform) ?? null,
    [codePlatforms, selectedPlatform]
  );

  const acceptSession = useCallback(async () => {
    const session = await currentUser();
    if (session.user.role.toLowerCase() !== "admin") {
      await logout().catch(() => undefined);
      setAuthPhase("forbidden");
      setAccountEmail("");
      return;
    }
    setConnectionError("");
    setAccountEmail(session.user.email);
    setAuthPhase("ready");
  }, []);

  useEffect(() => {
    let active = true;
    void currentUser()
      .then((session) => {
        if (!active) return;
        if (session.user.role.toLowerCase() !== "admin") {
          setAuthPhase("forbidden");
          return;
        }
        setAccountEmail(session.user.email);
        setAuthPhase("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setConnectionError(
          error instanceof StreamingBoxApiError && error.status === 401
            ? ""
            : apiMessage(error)
        );
        setAuthPhase("signed-out");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (result?.type !== "totp") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [result]);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password) return;
    const submittedPassword = password;
    setPassword("");
    setLoginBusy(true);
    setConnectionError("");
    try {
      await login(email.trim(), submittedPassword);
      await acceptSession();
    } catch (error) {
      setConnectionError(apiMessage(error));
      setAuthPhase("signed-out");
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleLogout() {
    await logout().catch(() => undefined);
    setAuthPhase("signed-out");
    setAccountEmail("");
    setResult(null);
    setSubscriptionId("");
    setManualCode("");
    setManualCodeError("");
  }

  async function handleRequest(action: StreamingBoxCodeAction = "code", platformSlug = selectedPlatform, requestedSubscriptionId = subscriptionId) {
    const targetPlatform = codePlatforms.find((platform) => platform.slug === platformSlug);
    const autoSelectedAccount = platformSlug !== selectedPlatform || requestedSubscriptionId !== subscriptionId;
    if (!targetPlatform || requestInFlight.current || (needsSubscriptionChoice && !autoSelectedAccount)) return;
    requestInFlight.current = true;
    setRequestBusy(true);
    onRequestBusyChange?.(true);
    setRequestError("");
    setManualCode("");
    setManualCodeError("");
    setDeliveryState("idle");
    setDeliveryError("");
    setResult(null);
    setCopied(false);
    try {
      await withStreamingBoxCodeLock(targetPlatform.slug, requestedSubscriptionId, async () => {
      const response = await requestStreamingBoxCode(targetPlatform.slug, requestedSubscriptionId, action);
      if (response.ok === false) {
        setRequestError(response.message || "No se pudo obtener el código.");
      } else {
        setResult(response);
        if (conversationId && response.code?.trim()) {
          const code = response.code.trim();
          if (!/^[\p{L}\p{N} -]{1,64}$/u.test(code)) {
            setDeliveryState("failed");
            setDeliveryError("El proveedor devolvió un formato inesperado. El código no se envió al chat.");
          } else {
            setDeliveryState("sending");
            const platformName = response.platform || targetPlatform.label;
            const text = `Tu código de acceso de ${platformName} es: ${code}`;
            const sent = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ text }),
            }).catch(() => null);
            if (!sent) {
              setDeliveryState("failed");
              setDeliveryError("No se pudo confirmar el envío. Revisa el chat antes de reenviar el código.");
            } else if (!sent.ok) {
              const payload = await sent.json().catch(() => null) as { error?: { message?: string } } | null;
              setDeliveryState("failed");
              setDeliveryError(payload?.error?.message || "No se pudo enviar el código a la conversación.");
            } else {
              setDeliveryState("sent");
              try {
                await onCodeSent?.();
              } catch {
                // El envío ya quedó hecho; una falla al refrescar la vista no debe reportarlo como fallido.
              }
            }
          }
        }
      }
      });
    } catch (error) {
      if (error instanceof StreamingBoxApiError && error.status === 401) {
        setEmail((current) => current || accountEmail);
        setAccountEmail("");
        setConnectionError("");
        setRequestError("Tu sesión de Streaming Box venció y no se pudo renovar. Inicia sesión de nuevo; conservamos el ID y la plataforma.");
        setAuthPhase("signed-out");
      } else {
        setRequestError(apiMessage(error));
      }
    } finally {
      requestInFlight.current = false;
      setRequestBusy(false);
      onRequestBusyChange?.(false);
    }
  }

  async function handleUseManualDisneyCode() {
    if (selected?.slug !== "disney" || requestInFlight.current) return;
    const code = manualCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setManualCodeError("Escribe los 6 dígitos del código recibido por correo.");
      return;
    }

    setManualCodeError("");
    setRequestError("");
    setDeliveryState("idle");
    setDeliveryError("");
    setCopied(false);
    setResult({
      ok: true,
      type: "email_code",
      platform: "Disney+",
      orderNumber: Number(subscriptionId),
      code,
    });

    // Si el panel no está asociado a un chat, conserva el flujo de mostrar/copiar.
    if (!conversationId) return;

    requestInFlight.current = true;
    setRequestBusy(true);
    setDeliveryState("sending");
    onRequestBusyChange?.(true);
    try {
      const sent = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: `Tu código de acceso de Disney+ es: ${code}` }),
      }).catch(() => null);
      if (!sent) {
        setDeliveryState("failed");
        setDeliveryError("No se pudo confirmar el envío. Revisa el chat antes de volver a enviarlo.");
      } else if (!sent.ok) {
        const payload = await sent.json().catch(() => null) as { error?: { message?: string } } | null;
        setDeliveryState("failed");
        setDeliveryError(payload?.error?.message || "No se pudo enviar el código a la conversación.");
      } else {
        setDeliveryState("sent");
        try {
          await onCodeSent?.();
        } catch {
          // El envío ya quedó guardado; no se debe reportar como fallido por un refresco.
        }
      }
    } finally {
      requestInFlight.current = false;
      setRequestBusy(false);
      onRequestBusyChange?.(false);
    }
  }

  async function copyValue(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setRequestError("No se pudo copiar. Selecciona el código y cópialo manualmente.");
    }
  }

  const totpSeconds = result?.type === "totp" && result.expiresAt
    ? Math.min(30, Math.max(0, Math.ceil((result.expiresAt - now) / 1000)))
    : null;
  const approvalUrl = result?.type === "approval_link"
    ? safeNetflixApprovalUrl(result.approvalUrl)
    : "";

  return (
    <main className={embedded ? "w-full min-w-0" : "h-full min-h-0 w-full overflow-x-hidden overflow-y-auto overscroll-contain"}>
      <div className={embedded ? "w-full min-w-0" : "mx-auto w-full max-w-5xl min-w-0 px-3 py-4 sm:p-6 lg:p-8"}>
      {!embedded && <div className="mb-6 flex min-w-0 flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-tint text-brand-ink">
            <KeyRound className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold">Códigos de acceso</h1>
            <p className="text-sm text-muted-foreground">Solicita códigos de pedidos activos de Streaming Box.</p>
          </div>
        </div>
        {authPhase === "ready" && (
          <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2 text-sm sm:gap-3">
            <span className="max-w-full truncate text-muted-foreground">{accountEmail}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => void handleLogout()}>
              <LogOut className="mr-2 h-4 w-4" aria-hidden /> Salir
            </Button>
          </div>
        )}
      </div>}

      {!embedded && <StreamingBoxCodeAutomationSettings />}

      {authPhase === "checking" ? (
        <Card><CardContent className="flex items-center gap-3 py-8 text-muted-foreground"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> Verificando la sesión de Streaming Box…</CardContent></Card>
      ) : authPhase === "forbidden" ? (
        <Card><CardContent className="flex items-start gap-3 py-6"><ShieldCheck className="mt-0.5 h-5 w-5 text-amber-500" aria-hidden /><p>Esta función necesita una sesión de administrador de Streaming Box. Cierra esa sesión e inicia con la cuenta administradora.</p></CardContent></Card>
      ) : authPhase === "signed-out" ? (
        <Card className="mx-auto max-w-lg">
          <CardHeader><CardTitle>Conectar con Streaming Box</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={handleLogin} className="space-y-4">
              <label className="block space-y-1.5 text-sm font-medium">Correo<Input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
              <label className="block space-y-1.5 text-sm font-medium">Contraseña<Input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
              {(connectionError || requestError) && <p role="alert" className="text-sm text-destructive">{connectionError || requestError}</p>}
              <Button className="w-full" disabled={loginBusy} type="submit">{loginBusy ? <><LoaderCircle className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Conectando…</> : "Entrar"}</Button>
            </form>
          </CardContent>
        </Card>
      ) : (
        <div className={`grid min-w-0 grid-cols-1 gap-4 ${embedded ? "lg:grid-cols-[minmax(0,1.2fr)_minmax(15rem,0.8fr)]" : "xl:grid-cols-[minmax(0,1.2fr)_minmax(15rem,0.8fr)]"}`}>
          <Card className="min-w-0 overflow-hidden">
            <CardHeader><CardTitle>Solicitar código</CardTitle></CardHeader>
            <CardContent className="space-y-5">
              {!!subscriptions.length && <label className="block space-y-1.5 text-sm font-medium">Cuentas de esta conversación
                <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" disabled={requestBusy || codePlatformsLoading}
                  value={subscriptionConfirmed ? subscriptionId : ""} onChange={(event) => {
                    const id = event.target.value;
                    const account = subscriptions.find((item) => String(item.id) === id);
                    setSubscriptionId(id);
                    setSubscriptionConfirmed(Boolean(id));
                    setManualCode("");
                    setManualCodeError("");
                    setResult(null);
                    setRequestError("");
                    setDeliveryState("idle");
                    setDeliveryError("");
                    if (!id || !account) return;
                    const platform = platformForSubscription(account.platform, codePlatforms);
                    if (!platform) {
                      setSelectedPlatform("");
                      setRequestError(`No encontré una plataforma de códigos compatible con “${account.platform}”. Selecciónala manualmente.`);
                      return;
                    }
                    setSelectedPlatform(platform.slug);
                    void handleRequest("code", platform.slug, id);
                  }}>
                  <option value="">Elige la cuenta que requiere el código</option>
                  {subscriptions.map((item) => <option key={item.id} value={item.id}>{item.platform} · ID {item.id} · vence {item.expiresOn}</option>)}
                </select>
                {needsSubscriptionChoice && <span className="block text-xs text-warning-text">Hay varias cuentas: elige una o escribe expresamente su ID antes de solicitar el código.</span>}
              </label>}
              <label className="block space-y-1.5 text-sm font-medium">
                ID de suscripción
                <Input
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Ej. 8147"
                  value={subscriptionId}
                  disabled={requestBusy}
                  onChange={(event) => { setSubscriptionId(event.target.value.replace(/\D/g, "")); setSubscriptionConfirmed(true); setManualCode(""); setManualCodeError(""); }}
                  onKeyDown={(event) => { if (event.key === "Enter" && selected && selected.slug !== "netflix") { event.preventDefault(); void handleRequest(); } }}
                />
                <span className="block text-xs font-normal text-muted-foreground">Usa el ID de suscripción de la entrega. Es distinto del código que muestra el TV y del número ORD-…</span>
              </label>

              <div>
                <p className="mb-2 text-sm font-medium">Plataforma</p>
                <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
                  {codePlatforms.map((platform) => {
                    const active = selectedPlatform === platform.slug;
                    return (
                      <button
                        key={platform.slug}
                        type="button"
                        disabled={requestBusy}
                        aria-pressed={active}
                        onClick={() => { setSelectedPlatform(platform.slug); setResult(null); setRequestError(""); setManualCode(""); setManualCodeError(""); setDeliveryState("idle"); setDeliveryError(""); }}
                        className={`flex min-h-24 min-w-0 flex-col items-center justify-center gap-2 rounded-xl border p-2.5 text-center transition-colors sm:p-3 ${active ? "border-brand-soft bg-brand-tint text-brand-text" : "border-border bg-card hover:bg-row-hover"}`}
                      >
                        <span className="text-2xl" aria-hidden>{platform.icon}</span>
                        <span className="w-full break-words text-xs font-semibold">{platform.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selected && (selected.slug === "netflix" ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Tipo de solicitud</p>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      ["code", "Inicio"],
                      ["approve", "Aprobar"],
                      ["temporary", "Temporal"],
                    ] as const).map(([action, label]) => (
                      <Button key={action} type="button" disabled={!subscriptionId.trim() || requestBusy || needsSubscriptionChoice} variant="outline" onClick={() => void handleRequest(action)}>
                        {requestBusy ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}{label}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : (
                <Button type="button" className="w-full" disabled={!subscriptionId.trim() || requestBusy || needsSubscriptionChoice} onClick={() => void handleRequest()}>
                  {requestBusy ? <><LoaderCircle className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Consultando…</> : <><KeyRound className="mr-2 h-4 w-4" aria-hidden /> Pedir código</>}
                </Button>
              ))}

              {selected?.slug === "disney" && <p className="text-xs text-muted-foreground">Disney permite un código por compra y solo dentro de la ventana autorizada por el servicio.</p>}
              {selected?.slug === "youtube-premium-totp" && <p className="text-xs text-muted-foreground">El código temporal cambia cada 30 segundos. Consulta el ID de suscripción, no el número ORD.</p>}
              {requestError && <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger-soft bg-danger-tint p-3 text-sm text-danger-text"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{requestError}</div>}
              {selected?.slug === "disney" && <div className="space-y-3 rounded-lg border border-border bg-subtle p-3">
                <p className="text-sm">¿Ya llegó el código al correo? Pégalo aquí. Esto no vuelve a solicitar otro código.</p>
                <label className="block space-y-1.5 text-sm font-medium">Código recibido por correo
                  <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={manualCode}
                    disabled={requestBusy} onChange={(event) => { setManualCode(event.target.value.replace(/\D/g, "").slice(0, 6)); setManualCodeError(""); }} />
                </label>
                {manualCodeError && <p role="alert" className="text-xs text-danger-text">{manualCodeError}</p>}
                <Button type="button" variant="outline" className="w-full" disabled={requestBusy || manualCode.length !== 6}
                  onClick={() => void handleUseManualDisneyCode()}>
                  {requestBusy ? <><LoaderCircle className="mr-2 h-4 w-4 animate-spin" aria-hidden />Enviando…</> : conversationId ? "Enviar código recibido al chat" : "Mostrar código recibido"}
                </Button>
              </div>}
            </CardContent>
          </Card>

          <Card className="h-fit min-w-0 overflow-hidden">
            <CardHeader><CardTitle>Resultado</CardTitle></CardHeader>
            <CardContent>
              {requestBusy ? (
                <div className="flex min-h-36 flex-col items-center justify-center gap-3 text-sm text-muted-foreground"><LoaderCircle className="h-6 w-6 animate-spin text-brand-ink" aria-hidden />{deliveryState === "sending" ? "Enviando el código al cliente…" : "Consultando el proveedor de códigos…"}</div>
              ) : result ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold"><Check className="h-4 w-4 text-emerald-500" aria-hidden />{result.platform || selected?.label} · #{result.orderNumber || subscriptionId.replace(/^#/, "")}</div>
                  {deliveryState === "sent" && <p role="status" className="rounded-lg border border-success-soft bg-success-tint p-3 text-sm text-success-text">Código enviado a la conversación de WhatsApp.</p>}
                  {deliveryState === "failed" && <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger-soft bg-danger-tint p-3 text-sm text-danger-text"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{deliveryError}</div>}
                  {approvalUrl ? (
                    <div className="min-w-0 space-y-3 rounded-xl border border-border bg-subtle p-3 sm:p-4">
                      <p className="text-sm">Netflix requiere aprobar el inicio de sesión desde el dispositivo del cliente.</p>
                      <a className="inline-flex max-w-full items-center gap-2 break-all text-sm font-semibold text-brand-ink underline" href={approvalUrl} target="_blank" rel="noopener noreferrer">Abrir aprobación segura <ExternalLink className="h-4 w-4 shrink-0" aria-hidden /></a>
                      <Button type="button" variant="outline" className="w-full" onClick={() => void copyValue(approvalUrl)}>{copied ? <Check className="mr-2 h-4 w-4" aria-hidden /> : <Copy className="mr-2 h-4 w-4" aria-hidden />}{copied ? "Copiado" : "Copiar enlace"}</Button>
                    </div>
                  ) : result.code ? (
                    <div className="rounded-xl border border-border bg-subtle p-4">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{result.type === "totp" ? "Código temporal" : result.type === "email_code" ? "Código recuperado del correo" : "Código de acceso"}</p>
                      <div className="flex items-center justify-between gap-3">
                        <code className="break-all text-2xl font-bold tracking-widest">{result.code}</code>
                        <Button type="button" size="icon" variant="outline" aria-label="Copiar código" onClick={() => void copyValue(result.code!)}>{copied ? <Check className="h-4 w-4" aria-hidden /> : <Clipboard className="h-4 w-4" aria-hidden />}</Button>
                      </div>
                      {totpSeconds !== null && <p className="mt-3 text-xs text-muted-foreground">{totpSeconds > 0 ? `Válido durante ${totpSeconds} s` : "El código expiró; vuelve a consultarlo."}</p>}
                      {result.type === "totp" && <Button type="button" variant="outline" className="mt-3 w-full" onClick={() => void handleRequest()}>Actualizar código</Button>}
                      {copied && <p className="mt-2 text-xs text-success-text">Copiado al portapapeles.</p>}
                    </div>
                  ) : (
                    <p className="rounded-lg border border-border p-3 text-sm">La solicitud se completó, pero el proveedor no devolvió un código para mostrar.</p>
                  )}
                  <p className="text-xs text-muted-foreground">{deliveryState === "sent" ? "El código también quedó en el historial de esta conversación." : conversationId ? "Al obtener el código, se enviará automáticamente a esta conversación." : "El código se muestra solo en esta pantalla y no se guarda en el CRM."}</p>
                </div>
              ) : (
                <div className="flex min-h-36 flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground"><KeyRound className="h-7 w-7" aria-hidden />Ingresa el ID, elige una plataforma y solicita el código.</div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
      </div>
    </main>
  );
}
