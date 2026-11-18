"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MessageCircle,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatPhone } from "@/lib/utils";
import { useEvents } from "@/components/use-events";
import {
  addMonths,
  monthWeeks,
  startOfMonth,
  visibleRange,
} from "@/lib/time/calendar";

type ReminderStatus = "pending" | "sending" | "sent" | "needs_review" | "skipped";
type ReminderPageSize = 10 | 20 | 30;

type Reminder = {
  id: string;
  conversationId: string;
  contact: { id: string; name: string; phone: string | null };
  orderCode: string;
  platformName: string;
  durationDays: number;
  soldOn: string;
  remindOn: string;
  expiresOn: string;
  status: ReminderStatus;
  attempts: number;
  sentAt: string | null;
  lastError: string | null;
  message: string;
};

const STATUS: Record<ReminderStatus, { label: string; badge: string; dot: string }> = {
  pending: { label: "Programado", badge: "border-blue-500/40 bg-blue-500/10 text-blue-300", dot: "bg-blue-400" },
  sending: { label: "Enviando", badge: "border-amber-500/40 bg-amber-500/10 text-amber-300", dot: "bg-amber-400" },
  sent: { label: "Enviado", badge: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300", dot: "bg-emerald-400" },
  needs_review: { label: "Requiere revisión", badge: "border-orange-500/40 bg-orange-500/10 text-orange-300", dot: "bg-orange-400" },
  skipped: { label: "Omitido", badge: "border-border bg-muted text-muted-foreground", dot: "bg-muted-foreground" },
};

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function displayDate(iso: string, options: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "long",
  year: "numeric",
}) {
  return new Intl.DateTimeFormat("es-CO", {
    ...options,
    timeZone: "America/Bogota",
  }).format(new Date(`${iso}T12:00:00Z`));
}

export function RemindersCalendar({ initialDate }: { initialDate: string }) {
  const [anchor, setAnchor] = useState(startOfMonth(initialDate));
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [reminderPage, setReminderPage] = useState(1);
  const [reminderPageSize, setReminderPageSize] = useState<ReminderPageSize>(10);
  const [platformFilter, setPlatformFilter] = useState<string | null>(null);
  const range = useMemo(() => visibleRange("mes", anchor), [anchor]);
  const days = useMemo(() => monthWeeks(anchor), [anchor]);
  const remindersByDate = useMemo(() => {
    const grouped = new Map<string, Reminder[]>();
    for (const reminder of reminders) {
      const current = grouped.get(reminder.remindOn) ?? [];
      current.push(reminder);
      grouped.set(reminder.remindOn, current);
    }
    return grouped;
  }, [reminders]);
  const selectedDateReminders = remindersByDate.get(selectedDate) ?? [];
  const selectedReminders = selectedDateReminders.filter(
    (reminder) => !platformFilter || reminder.platformName === platformFilter,
  );
  const reminderPageCount = Math.max(1, Math.ceil(selectedReminders.length / reminderPageSize));
  const visibleReminderPage = Math.min(reminderPage, reminderPageCount);
  const paginatedReminders = selectedReminders.slice(
    (visibleReminderPage - 1) * reminderPageSize,
    visibleReminderPage * reminderPageSize
  );
  const monthReminders = useMemo(
    () => reminders.filter((reminder) => reminder.remindOn.startsWith(anchor.slice(0, 7))),
    [reminders, anchor]
  );
  const pendingCount = monthReminders.filter((reminder) => reminder.status === "pending" || reminder.status === "sending").length;
  const sentCount = monthReminders.filter((reminder) => reminder.status === "sent").length;
  const reviewCount = monthReminders.filter((reminder) => reminder.status === "needs_review").length;
  const platformSummary = useMemo(() => {
    const grouped = new Map<string, { total: number; pending: number; sent: number; review: number; skipped: number }>();
    for (const reminder of monthReminders) {
      const current = grouped.get(reminder.platformName) ?? { total: 0, pending: 0, sent: 0, review: 0, skipped: 0 };
      current.total++;
      if (reminder.status === "pending" || reminder.status === "sending") current.pending++;
      else if (reminder.status === "sent") current.sent++;
      else if (reminder.status === "needs_review") current.review++;
      else if (reminder.status === "skipped") current.skipped++;
      grouped.set(reminder.platformName, current);
    }
    return [...grouped.entries()]
      .map(([platform, counts]) => ({ platform, ...counts }))
      .sort((a, b) => b.total - a.total || a.platform.localeCompare(b.platform, "es"));
  }, [monthReminders]);
  const monthTitle = displayDate(`${anchor.slice(0, 7)}-01`, { month: "long", year: "numeric" });

  useEvents({
    onConversationUpdated: () => setRefreshKey((value) => value + 1),
  });

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void (async () => {
      const params = new URLSearchParams({ from: range.from, to: range.to });
      const response = await fetch(`/api/sales/reminders?${params}`, {
        signal: controller.signal,
        cache: "no-store",
      }).catch(() => null);
      if (controller.signal.aborted) return;
      if (!response?.ok) {
        setError("No se pudieron cargar los recordatorios. Intenta actualizar la vista.");
        setLoading(false);
        return;
      }
      const result = (await response.json().catch(() => null)) as { reminders?: Reminder[] } | null;
      if (controller.signal.aborted) return;
      if (!result || !Array.isArray(result.reminders)) {
        setError("El servidor devolvió una respuesta inválida.");
      } else {
        setReminders(result.reminders);
      }
      setLoading(false);
    })();
    return () => controller.abort();
  }, [range.from, range.to, refreshKey]);

  function changeMonth(delta: -1 | 1) {
    const next = addMonths(anchor, delta);
    setAnchor(next);
    setSelectedDate(next);
    setPlatformFilter(null);
    setReminderPage(1);
  }

  function goToToday() {
    setAnchor(startOfMonth(initialDate));
    setSelectedDate(initialDate);
    setPlatformFilter(null);
    setReminderPage(1);
  }

  return (
    <div className="h-full overflow-y-auto p-3 sm:p-4 xl:p-5">
      <div className="mx-auto max-w-[1720px] space-y-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <CalendarClock className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h1 className="text-xl font-bold">Recordatorios de vencimiento</h1>
              <p className="text-sm text-muted-foreground">Calendario de mensajes automáticos por las ventas del CRM.</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
            Actualizar
          </Button>
        </header>

        <div className="grid gap-2 sm:grid-cols-3">
          <Card className="flex items-center gap-3 p-3 sm:p-3.5">
            <Clock3 className="h-5 w-5 shrink-0 text-blue-300" aria-hidden />
            <div><p className="text-lg font-bold tabular-nums">{pendingCount}</p><p className="text-xs text-muted-foreground">Programados este mes</p></div>
          </Card>
          <Card className="flex items-center gap-3 p-3 sm:p-3.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-300" aria-hidden />
            <div><p className="text-lg font-bold tabular-nums">{sentCount}</p><p className="text-xs text-muted-foreground">Enviados este mes</p></div>
          </Card>
          <Card className="flex items-center gap-3 p-3 sm:p-3.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-orange-300" aria-hidden />
            <div><p className="text-lg font-bold tabular-nums">{reviewCount}</p><p className="text-xs text-muted-foreground">Requieren revisión</p></div>
          </Card>
        </div>

        <section aria-labelledby="platform-summary-heading" className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 id="platform-summary-heading" className="text-sm font-bold">Resumen por plataforma</h2>
            <span className="text-xs capitalize text-muted-foreground">{monthTitle} · {monthReminders.length} recordatorios</span>
          </div>
          {loading ? (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5" aria-label="Cargando resumen por plataforma">
              {[0, 1, 2, 3, 4].map((item) => <Card key={item} className="h-[76px] animate-pulse bg-muted/30" />)}
            </div>
          ) : platformSummary.length === 0 ? (
            <Card className="px-4 py-3 text-sm text-muted-foreground">No hay recordatorios en este mes.</Card>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
              {platformSummary.map((item) => (
                <button key={item.platform} type="button" aria-pressed={platformFilter === item.platform}
                  aria-label={`${platformFilter === item.platform ? "Quitar filtro de" : "Filtrar por"} ${item.platform}: ${item.total} recordatorios este mes`}
                  onClick={() => { setPlatformFilter((current) => current === item.platform ? null : item.platform); setReminderPage(1); }}
                  className={`min-w-0 rounded-lg border px-3 py-2.5 text-left shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${platformFilter === item.platform ? "border-brand bg-brand-tint" : "border-border-strong bg-card hover:bg-accent/50"}`}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold" title={item.platform}>{item.platform}</span>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">{item.total}</span>
                  </span>
                  <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span><b className="font-semibold text-blue-300">{item.pending}</b> programados</span>
                    <span><b className="font-semibold text-emerald-300">{item.sent}</b> enviados</span>
                    <span><b className="font-semibold text-orange-300">{item.review}</b> revisión</span>
                    <span><b className="font-semibold text-muted-foreground">{item.skipped}</b> omitidos</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <div className={`grid ${selectedReminders.length > 2 ? "items-stretch" : "items-start"} gap-3 xl:grid-cols-[minmax(0,1.05fr)_minmax(440px,0.95fr)] 2xl:gap-4`}>
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5 sm:px-4">
              <h2 className="text-base font-bold capitalize">{monthTitle}</h2>
              <div className="flex items-center gap-1">
                <Button size="icon" variant="ghost" aria-label="Mes anterior" onClick={() => changeMonth(-1)}><ChevronLeft className="h-4 w-4" /></Button>
                <Button size="sm" variant="outline" onClick={goToToday}>Hoy</Button>
                <Button size="icon" variant="ghost" aria-label="Mes siguiente" onClick={() => changeMonth(1)}><ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>
            <div className="grid grid-cols-7 border-b bg-muted/30">
              {WEEKDAYS.map((weekday) => <div key={weekday} className="py-1.5 text-center text-[11px] font-medium text-muted-foreground">{weekday}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {days.flat().map((date) => {
                const onDate = remindersByDate.get(date) ?? [];
                const inMonth = date.slice(0, 7) === anchor.slice(0, 7);
                const selected = date === selectedDate;
                return (
                  <button
                    key={date}
                    type="button"
                    aria-label={`${displayDate(date)}${onDate.length ? `, ${onDate.length} recordatorios` : ""}`}
                    aria-pressed={selected}
                    onClick={() => {
                      setSelectedDate(date);
                      setReminderPage(1);
                    }}
                    className={`min-h-[58px] border-b border-r p-1 text-left transition-colors sm:min-h-[76px] sm:p-1.5 ${selected ? "bg-brand-soft ring-1 ring-inset ring-brand" : "hover:bg-accent/60"} ${inMonth ? "" : "text-muted-foreground/50"}`}
                  >
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${date === initialDate ? "bg-brand text-brand-fg font-bold" : ""}`}>{Number(date.slice(-2))}</span>
                    {onDate.length > 0 && (
                      <span className="mt-1 flex flex-wrap items-center gap-1" aria-hidden="true">
                        {onDate.slice(0, 4).map((reminder) => <span key={reminder.id} className={`h-1.5 w-1.5 rounded-full ${STATUS[reminder.status].dot}`} />)}
                        {onDate.length > 4 && <span className="text-[10px] text-muted-foreground">+{onDate.length - 4}</span>}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2 border-t px-3 py-2.5 text-[11px] text-muted-foreground sm:px-4">
              {(["pending", "sent", "needs_review"] as const).map((status) => <span key={status} className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${STATUS[status].dot}`} />{STATUS[status].label}</span>)}
            </div>
          </Card>

          <Card className={`flex max-h-[72dvh] flex-col overflow-hidden p-0 ${selectedReminders.length > 2 ? "min-h-[320px]" : "h-fit"}`}>
            <div className="border-b p-3 sm:p-4">
              <h2 className="font-bold capitalize">{displayDate(selectedDate, { weekday: "long", day: "numeric", month: "long" })}</h2>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] text-muted-foreground">{selectedReminders.length} recordatorio(s) para esta fecha{platformFilter ? ` · ${platformFilter}` : ""}</p>
                {platformFilter && <button type="button" onClick={() => { setPlatformFilter(null); setReminderPage(1); }} className="rounded px-1 py-1 text-xs font-semibold text-brand-text underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Quitar filtro</button>}
                {selectedReminders.length > 0 && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  Mostrar
                  <select
                    value={reminderPageSize}
                    onChange={(event) => {
                      setReminderPageSize(Number(event.target.value) as ReminderPageSize);
                      setReminderPage(1);
                    }}
                    aria-label="Recordatorios por página"
                    className="h-8 rounded-md border border-input bg-card px-2 text-sm text-foreground"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={30}>30</option>
                  </select>
                  por página
                </label>
                )}
              </div>
              {selectedReminders.length > 0 && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Mostrando {(visibleReminderPage - 1) * reminderPageSize + 1}–
                  {Math.min(visibleReminderPage * reminderPageSize, selectedReminders.length)}
                  {` de ${selectedReminders.length}`}
                </p>
              )}
            </div>
            {loading ? (
              <div className="flex min-h-[150px] flex-1 flex-col gap-2 p-3" aria-label="Cargando recordatorios">
                {[0, 1, 2, 3].map((item) => <div key={item} className="h-[68px] animate-pulse rounded-lg bg-muted/30" />)}
              </div>
            ) : error ? (
              <div role="alert" className="m-3 flex flex-1 items-center rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>
            ) : selectedReminders.length === 0 ? (
              <div className="m-3 flex min-h-[150px] flex-1 flex-col justify-center rounded-lg border border-dashed p-5 text-center">
                <MessageCircle className="mx-auto mb-2 h-5 w-5 text-muted-foreground" aria-hidden />
                <p className="text-sm font-medium">{platformFilter ? `No hay recordatorios de ${platformFilter} para este día` : "No hay recordatorios para este día"}</p>
                <p className="mt-1 text-xs text-muted-foreground">{platformFilter ? "Elige otra fecha o quita el filtro de plataforma." : "Los próximos envíos aparecerán aquí automáticamente."}</p>
              </div>
            ) : (
              <div className={selectedReminders.length > 2
                ? "min-h-0 max-h-[calc(72dvh-200px)] flex-1 space-y-2 overflow-y-auto p-3"
                : "space-y-2 p-3"}>
                {paginatedReminders.map((reminder) => (
                  <article key={reminder.id} className="rounded-lg border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold">{reminder.contact.name} · {reminder.platformName}</h3>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">{formatPhone(reminder.contact.phone) || "WhatsApp"} · Orden {reminder.orderCode}</p>
                      </div>
                      <Badge variant="outline" className={`shrink-0 ${STATUS[reminder.status].badge}`}>{STATUS[reminder.status].label}</Badge>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">Vence el <strong className="font-medium text-foreground">{displayDate(reminder.expiresOn)}</strong></p>
                    {reminder.sentAt && <p className="mt-1 text-xs text-muted-foreground">Enviado: {new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" }).format(new Date(reminder.sentAt))}</p>}
                    {reminder.lastError && reminder.status !== "sent" && <p className="mt-2 text-xs text-orange-300">{reminder.lastError}</p>}
                    <details className="mt-2 rounded-md bg-muted/40 px-2.5 py-2">
                      <summary className="cursor-pointer text-xs font-medium">{reminder.status === "sent" ? "Ver mensaje enviado" : "Ver mensaje que se enviará"}</summary>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{reminder.message}</p>
                    </details>
                    <Link className="mt-2 inline-flex text-xs font-semibold text-brand-text hover:underline" href={`/inbox?contact=${encodeURIComponent(reminder.contact.id)}`}>
                      Abrir chat
                    </Link>
                  </article>
                ))}
              </div>
            )}
            {!loading && !error && selectedReminders.length > 0 && (
              <div className="flex shrink-0 items-center justify-center gap-2 border-t p-2.5">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={visibleReminderPage <= 1}
                  onClick={() => setReminderPage((current) => Math.max(1, current - 1))}
                >
                  Anterior
                </Button>
                <span className="min-w-24 text-center text-xs text-muted-foreground">
                  Página {visibleReminderPage} de {reminderPageCount}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={visibleReminderPage >= reminderPageCount}
                  onClick={() =>
                    setReminderPage((current) => Math.min(reminderPageCount, current + 1))
                  }
                >
                  Siguiente
                </Button>
              </div>
            )}
          </Card>
        </div>

        <p className="text-xs text-muted-foreground">La fecha programada se calcula tres días antes del vencimiento (o el mismo día si el plan dura tres días o menos). El envío se intenta entre las 10:00 a. m. y las 6:00 p. m., hora de Colombia, por el chat y la línea de WhatsApp de la venta.</p>
      </div>
    </div>
  );
}
