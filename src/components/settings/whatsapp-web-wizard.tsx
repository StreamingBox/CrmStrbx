"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Plus, Smartphone } from "lucide-react";
import Image from "next/image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Account = {
  id: string;
  label: string;
  autoConnect: boolean;
  manualOnly?: boolean;
  connector?: "web" | "rust";
  enabled: boolean;
  state: "disabled" | "disconnected" | "starting" | "qr" | "ready" | "auth_failure";
  qrDataUrl: string | null;
  phone: string | null;
  name: string | null;
  error: string | null;
};

export function WhatsappWebWizard() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/settings/whatsapp-web", { cache: "no-store" }).catch(() => null);
    if (!res) {
      setError("No se pudo consultar WhatsApp Web.");
      setLoading(false);
      return;
    }
    const data = (await res.json().catch(() => null)) as { accounts?: Account[] } | null;
    if (!res.ok || !data?.accounts) {
      setError("No se pudo consultar el estado de las sesiones.");
    } else {
      setAccounts(data.accounts);
      setError(data.accounts.find((account) => account.error)?.error ?? null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const pending = accounts.some((account) => ["starting", "qr"].includes(account.state));
    if (!pending && !accounts.some((account) => account.connector === "rust")) return;
    const timer = window.setInterval(() => void refresh(), pending ? 2000 : 15000);
    return () => window.clearInterval(timer);
  }, [accounts, refresh]);

  async function start(accountId?: string) {
    setBusyId(accountId ?? "new");
    setError(null);
    const res = await fetch("/api/settings/whatsapp-web", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(accountId ? { accountId } : {}),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as {
      account?: Account;
      error?: { message?: string };
    } | null;
    if (res?.ok && data?.account) {
      setAccounts((current) => {
        const exists = current.some((item) => item.id === data.account!.id);
        return exists
          ? current.map((item) => item.id === data.account!.id ? data.account! : item)
          : [...current, data.account!];
      });
    } else {
      setError(data?.error?.message ?? "No se pudo iniciar WhatsApp Web.");
    }
    setBusyId(null);
  }

  async function disconnect(account: Account) {
    if (!window.confirm(`Se cerrará la sesión ${account.label}. Las demás líneas seguirán conectadas.`)) return;
    setBusyId(account.id);
    const res = await fetch("/api/settings/whatsapp-web", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId: account.id }),
    }).catch(() => null);
    if (res?.ok) {
      setAccounts((current) => current.map((item) => item.id === account.id
        ? { ...item, state: "disconnected", qrDataUrl: null, phone: null, name: null, error: null, autoConnect: false }
        : item));
      setError(null);
    } else {
      setError("No se pudo cerrar esa sesión de WhatsApp Web.");
    }
    setBusyId(null);
  }

  async function addAccount() {
    setAdding(true);
    await start();
    setAdding(false);
  }

  if (loading) return <p className="text-sm text-muted-foreground">Cargando sesiones…</p>;

  return (
    <div className="max-w-3xl space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle>Conectar WhatsApp Web</CardTitle>
            <CardDescription className="mt-2">
              Vincula varios números escaneando un QR por cada cuenta. Las conversaciones
              responderán desde la línea por la que las inició el cliente.
            </CardDescription>
          </div>
          <Button onClick={() => void addAccount()} disabled={adding}>
            <Plus className="mr-2 h-4 w-4" />
            {adding ? "Preparando…" : "Conectar otro número"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="rounded-md border border-warning-soft bg-warning-tint p-4 text-sm text-warning-text">
            <div className="flex gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Este modo usa sesiones QR de WhatsApp Web. Las líneas con Chromium abren un
                navegador en el servidor; las líneas sin Chromium usan un servicio independiente.
                WhatsApp puede cerrar sesiones o restringir números: úsalo solo con líneas
                de prueba.
              </p>
            </div>
          </div>

          {accounts.length === 0 && (
            <div className="rounded-lg border p-5 text-sm text-muted-foreground">
              Aún no hay números vinculados. Pulsa «Conectar otro número» para generar el primer QR.
            </div>
          )}

          {accounts.map((account) => (
            <section key={account.id} className="space-y-4 rounded-lg border p-5">
              <div className="flex flex-wrap items-center gap-3">
                {account.state === "ready" ? (
                  <CheckCircle2 className="h-5 w-5 text-success" />
                ) : <Smartphone className="h-5 w-5 text-primary" />}
                <div className="min-w-[12rem] flex-1 text-sm">
                  <p className="font-medium">{account.label}</p>
                  <p className="text-muted-foreground">
                    {account.phone ? `+${account.phone}` : account.name ?? stateLabel(account.state)}
                    {account.phone && account.name ? ` · ${account.name}` : ""}
                  </p>
                </div>
                {account.state === "ready" && <Badge variant="success">Activo</Badge>}
                {account.state === "starting" && <Badge variant="secondary">Iniciando</Badge>}
                {account.manualOnly && <Badge variant="secondary">Atención manual</Badge>}
                {account.state === "disabled" && account.error && <Badge variant="secondary">Suspendido</Badge>}
                {account.connector === "rust" ? <Badge variant="secondary">Sin Chromium</Badge> : ["ready", "qr", "starting"].includes(account.state) ? (
                  <Button variant="outline" size="sm" disabled={busyId === account.id} onClick={() => void disconnect(account)}>
                    {account.state === "ready" ? "Desvincular" : "Cancelar"}
                  </Button>
                ) : !["qr", "starting"].includes(account.state) ? (
                  <Button size="sm" disabled={busyId === account.id || !account.enabled} onClick={() => void start(account.id)}>
                    {busyId === account.id ? "Iniciando…" : account.manualOnly ? "Conectar en modo manual" : account.state === "auth_failure" ? "Generar QR nuevo" : "Conectar / reintentar"}
                  </Button>
                ) : null}
              </div>

              {account.manualOnly && <p className="text-sm text-muted-foreground">
                Recibe mensajes y responde tú desde el CRM en chats iniciados por el cliente.
                El bot, los saludos y los recordatorios automáticos están desactivados en esta línea.
                Antes de vincular, comprueba que terminó la restricción en WhatsApp Business.
              </p>}

              {account.state === "qr" && account.qrDataUrl ? (
                <div className="flex flex-col items-center gap-4 rounded-lg border p-5 text-center">
                  <div>
                    <p className="font-medium">Escanea el QR para {account.label}</p>
                    <p className="text-sm text-muted-foreground">
                      WhatsApp → Dispositivos vinculados → Vincular un dispositivo
                    </p>
                  </div>
                  <Image src={account.qrDataUrl} alt={`Código QR para ${account.label}`} width={320} height={320} unoptimized className="h-80 w-80 rounded-md border p-2" />
                </div>
              ) : null}
              {account.error && <p className="text-sm text-destructive" role="alert">{account.error}</p>}
            </section>
          ))}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </CardContent>
      </Card>
    </div>
  );
}

function stateLabel(state: Account["state"]): string {
  switch (state) {
    case "starting": return "Iniciando WhatsApp Web…";
    case "qr": return "Esperando escaneo del código QR";
    case "auth_failure": return "La sesión necesita reconectarse";
    case "disabled": return "Transporte WhatsApp Web desactivado";
    default: return "Sin conectar";
  }
}
