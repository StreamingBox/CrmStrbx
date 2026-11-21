"use client";

import { useCallback, useEffect, useState } from "react";
import { BookOpenCheck, Check, ChevronLeft, ChevronRight, Clock3, RefreshCw, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Run = {
  id: string; date: string; status: "running" | "done" | "failed";
  eligibleConversations: number; analyzedConversations: number; proposedRules: number;
  summary: string | null; error: string | null; startedAt: string; finishedAt: string | null;
};
type Rule = {
  id: string; runId: string; status: "pending" | "approved" | "rejected";
  action: "handoff" | "quick_reply"; triggerPhrases: string[];
  quickReplyShortcut: string | null; explanation: string;
  examples: Array<{ customer: string; owner: string }>; createdAt: string;
};
type Dashboard = {
  runs: Run[]; todayRun: Run | null;
  history: { page: number; pageSize: number; total: number; pages: number };
  rules: Rule[]; aiConfigured: boolean; model: string | null; nextAnalysisDate: string;
};

function fechaBonita(value: string) {
  const [year = 1970, month = 1, day = 1] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day, 12)));
}

export function ConversationLearningClient() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState<5 | 10 | 20>(10);
  const [historySearchInput, setHistorySearchInput] = useState("");
  const [historySearch, setHistorySearch] = useState("");

  const refresh = useCallback(async () => {
    const query = new URLSearchParams({ page: String(historyPage), pageSize: String(historyPageSize), search: historySearch });
    const response = await fetch(`/api/learning?${query}`, { cache: "no-store" });
    if (!response.ok) throw new Error("No se pudo cargar el análisis de conversaciones.");
    setData(await response.json() as Dashboard);
  }, [historyPage, historyPageSize, historySearch]);

  useEffect(() => {
    setHistoryLoading(true);
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : "Error al cargar."))
      .finally(() => { setLoading(false); setHistoryLoading(false); });
  }, [refresh]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setHistoryPage(1);
      setHistorySearch(historySearchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [historySearchInput]);

  const todayRun = data?.todayRun ?? null;

  useEffect(() => {
    if (todayRun?.status !== "running") return;
    const timer = window.setInterval(() => { void refresh().catch(() => undefined); }, 5000);
    return () => window.clearInterval(timer);
  }, [todayRun?.status, refresh]);

  async function startAnalysis() {
    setStarting(true);
    setError(null);
    try {
      const response = await fetch("/api/learning", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retryFailed: todayRun?.status === "failed" }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error?.message ?? "No se pudo iniciar el análisis.");
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al analizar.");
    } finally {
      setStarting(false);
    }
  }

  async function review(rule: Rule, decision: "approved" | "rejected") {
    setReviewing(rule.id);
    setError(null);
    try {
      const response = await fetch(`/api/learning/${encodeURIComponent(rule.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error?.message ?? "No se pudo guardar la decisión.");
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar.");
    } finally {
      setReviewing(null);
    }
  }

  const pendingRules = data?.rules.filter((rule) => rule.status === "pending") ?? [];
  const activeRules = data?.rules.filter((rule) => rule.status === "approved") ?? [];
  const canStart = !starting && todayRun?.status !== "running" && todayRun?.status !== "done";
  const history = data?.history;
  const firstHistoryItem = history && history.total > 0 ? (history.page - 1) * history.pageSize + 1 : 0;
  const lastHistoryItem = history ? Math.min(history.page * history.pageSize, history.total) : 0;

  return (
    <main className="h-full min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
      <div className="mx-auto w-full min-w-0 max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-primary"><BookOpenCheck className="h-5 w-5" /></span>
            <div className="min-w-0">
              <h1 className="text-lg font-bold">Aprendizaje de conversaciones</h1>
              <p className="break-words text-sm text-text-2">Análisis diario de chats individuales para mejorar el árbol del agente.</p>
            </div>
          </div>
          <Button variant="outline" onClick={() => void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : "Error al actualizar."))} disabled={loading || historyLoading}>
            <RefreshCw className="h-4 w-4" /> Actualizar
          </Button>
        </div>

        <Card className="min-w-0">
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Clock3 className="h-4 w-4" /> Análisis incremental automático</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="break-words text-text-2">Cada día, desde las 2:00 a. m. de Bogotá, revisa solo chats individuales de WhatsApp del día anterior. Excluye grupos, contactos del sistema, revendedores y contactos personales, y evita repetir un día ya procesado.</p>
            <p className="break-words text-text-2">Selecciona hasta 12 ejemplos anonimizados variados por tema y por respuesta humana, automática o pendiente. Las consultas sin respuesta del dueño solo sirven como observaciones; una regla exige evidencia real de su respuesta y tu aprobación. El análisis usa una llamada a la API de Ajustes → IA, con un intento y hasta 750 tokens de salida.</p>
            <p className="break-words text-xs text-text-2">La muestra considera hasta 120 chats y los últimos 40 mensajes de texto de cada uno, únicamente de ayer. Puede omitir temas de otros chats y respuestas anteriores a ese límite; no representa todo el día.</p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="max-w-full [overflow-wrap:anywhere]" variant={data?.aiConfigured ? "success" : "secondary"}>{data?.aiConfigured ? `Proveedor listo${data.model ? ` · ${data.model}` : ""}` : "Configura la API en Ajustes → IA"}</Badge>
              <Badge variant="secondary">Ayer: {data ? fechaBonita(data.nextAnalysisDate) : "…"}</Badge>
              {todayRun && <Badge className="max-w-full whitespace-normal break-words" variant={todayRun.status === "failed" ? "destructive" : todayRun.status === "running" ? "warning" : "success"}>{todayRun.status === "running" ? "Analizando" : todayRun.status === "failed" ? "Requiere reintento" : "Analizado"}</Badge>}
              <Button onClick={() => void startAnalysis()} disabled={!canStart || !data?.aiConfigured}>
                <Sparkles className="h-4 w-4" />
                {starting ? "Analizando…" : todayRun?.status === "failed" ? "Reintentar análisis" : todayRun?.status === "running" ? "Análisis en curso" : todayRun?.status === "done" ? "Día ya analizado" : "Analizar ayer ahora"}
              </Button>
            </div>
            {todayRun && <p className="break-words text-xs text-text-2">{todayRun.eligibleConversations} chats elegibles · {todayRun.analyzedConversations} analizados · {todayRun.proposedRules} propuestas. {todayRun.summary ?? todayRun.error}</p>}
          </CardContent>
        </Card>

        {error && <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

        <section className="space-y-3">
          <div className="flex items-center justify-between"><h2 className="text-base font-semibold">Propuestas por revisar</h2><Badge variant="secondary">{pendingRules.length}</Badge></div>
          {loading && <p className="text-sm text-text-2">Cargando…</p>}
          {!loading && pendingRules.length === 0 && <Card><CardContent className="py-8 text-center text-sm text-text-2">No hay propuestas pendientes. Las reglas del agente siguen bajo tu control.</CardContent></Card>}
          {pendingRules.map((rule) => (
            <Card key={rule.id} className="min-w-0">
              <CardContent className="min-w-0 space-y-3 p-4">
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><Badge variant="warning">Pendiente</Badge><Badge variant="secondary">{rule.action === "handoff" ? "Pasar al dueño" : `Respuesta rápida /${rule.quickReplyShortcut}`}</Badge></div>
                    <p className="mt-2 break-words text-sm font-medium">Si el cliente dice algo como:</p>
                    <ul className="mt-1 flex min-w-0 flex-wrap gap-2">{rule.triggerPhrases.map((phrase) => <li key={phrase} className="min-w-0 max-w-full break-words rounded-md bg-secondary px-2 py-1 text-sm">“{phrase}”</li>)}</ul>
                    <p className="mt-2 break-words text-sm text-text-2">{rule.explanation}</p>
                  </div>
                  <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
                    <Button className="flex-1 sm:flex-none" variant="outline" size="sm" disabled={reviewing === rule.id} onClick={() => void review(rule, "rejected")}><X className="h-4 w-4" /> Rechazar</Button>
                    <Button className="flex-1 sm:flex-none" size="sm" disabled={reviewing === rule.id} onClick={() => void review(rule, "approved")}><Check className="h-4 w-4" /> Aprobar</Button>
                  </div>
                </div>
                {rule.examples.length > 0 && <details className="min-w-0 max-w-full rounded-lg border border-border p-3 text-sm"><summary className="cursor-pointer font-medium">Ver evidencia anonimizada</summary><div className="mt-3 space-y-2">{rule.examples.map((example, index) => <div key={`${rule.id}-${index}`} className="min-w-0 space-y-1 break-words"><p><span className="font-medium">Cliente:</span> {example.customer}</p><p><span className="font-medium">Dueño:</span> {example.owner}</p></div>)}</div></details>}
              </CardContent>
            </Card>
          ))}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between"><h2 className="text-base font-semibold">Reglas aprobadas y acumuladas</h2><Badge variant="success">{activeRules.length}</Badge></div>
          {activeRules.length === 0 ? <p className="text-sm text-text-2">Aún no has aprobado reglas nuevas.</p> : activeRules.map((rule) => <Card key={rule.id} className="min-w-0"><CardContent className="flex min-w-0 flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0 flex-1"><div className="flex min-w-0 flex-wrap gap-2">{rule.triggerPhrases.map((phrase) => <Badge className="max-w-full whitespace-normal break-words" key={phrase} variant="secondary">{phrase}</Badge>)}</div><p className="mt-2 break-words text-sm text-text-2">{rule.action === "handoff" ? "Pasa el chat al dueño" : `Envía la respuesta rápida /${rule.quickReplyShortcut}`}: {rule.explanation}</p></div><Badge className="shrink-0" variant="success">Activa en el agente</Badge></CardContent></Card>)}
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Historial diario</h2>
            <Badge variant="secondary">{history?.total ?? 0} días</Badge>
          </div>
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Input
              type="search"
              aria-label="Buscar en el historial por fecha o resumen"
              placeholder="Buscar por fecha o resumen…"
              value={historySearchInput}
              onChange={(event) => setHistorySearchInput(event.target.value)}
              className="min-w-0 sm:max-w-sm"
            />
            <label className="flex shrink-0 items-center gap-2 text-sm text-text-2">
              Mostrar
              <select
                aria-label="Días por página"
                value={historyPageSize}
                onChange={(event) => {
                  const size = Number(event.target.value);
                  if (size === 5 || size === 10 || size === 20) {
                    setHistoryPageSize(size);
                    setHistoryPage(1);
                  }
                }}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft"
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
              </select>
              por página
            </label>
          </div>
          {data?.runs.map((run) => <Card key={run.id} className="min-w-0"><CardContent className="flex min-w-0 flex-wrap items-center justify-between gap-3 p-4 text-sm"><div className="min-w-0 flex-1"><p className="font-medium">{fechaBonita(run.date)}</p><p className="mt-1 break-words text-text-2">{run.eligibleConversations} elegibles · {run.analyzedConversations} analizados · {run.proposedRules} propuestas</p>{run.summary && <p className="mt-1 break-words text-text-2">{run.summary}</p>}{run.error && <p className="mt-1 break-words text-destructive">{run.error}</p>}</div><Badge className="shrink-0" variant={run.status === "done" ? "success" : run.status === "failed" ? "destructive" : "warning"}>{run.status === "done" ? "Completado" : run.status === "failed" ? "Falló" : "En curso"}</Badge></CardContent></Card>)}
          {data?.history.total === 0 && <p className="text-sm text-text-2">{historySearch ? "No hay días que coincidan con la búsqueda." : "Todavía no hay análisis diarios."}</p>}
          {history && history.total > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <p className="text-sm text-text-2" aria-live="polite">Mostrando {firstHistoryItem}–{lastHistoryItem} de {history.total} días</p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" aria-label="Página anterior" disabled={history.page <= 1 || historyLoading} onClick={() => setHistoryPage((page) => Math.max(1, page - 1))}>
                <ChevronLeft className="h-4 w-4" /> Anterior
              </Button>
              <span className="text-sm text-text-2">{history.page} / {history.pages}</span>
              <Button variant="outline" size="sm" aria-label="Página siguiente" disabled={history.page >= history.pages || historyLoading} onClick={() => setHistoryPage((page) => Math.min(history.pages, page + 1))}>
                Siguiente <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>}
        </section>
      </div>
    </main>
  );
}
