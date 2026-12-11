"use client";

import { useEffect, useState } from "react";
import type {
  AdsBlockDto,
  BotBlockDto,
  ReminderAnalyticsBlockDto,
  SalesBlockDto,
} from "@/lib/analytics";
import { AdsSection } from "./ads-section";
import { BotSection } from "./bot-section";
import { defaultRange, RangePicker, type Range } from "./range-picker";
import { RemindersSection } from "./reminders-section";
import { SalesSection } from "./sales-section";

type Block<T> = { data: T | null; loading: boolean; error: string | null };

const inicial = <T,>(): Block<T> => ({ data: null, loading: true, error: null });

/**
 * Pide un bloque y lo deja en su estado. Mientras llega, CONSERVA lo anterior
 * (la sección lo atenúa): vaciar en cada cambio de rango haría saltar la
 * pantalla. Una respuesta que llega tarde, de un rango que ya no es el
 * elegido, se descarta con el `AbortSignal`.
 */
async function cargar<T>(
  url: string,
  set: (update: (prev: Block<T>) => Block<T>) => void,
  signal: AbortSignal
): Promise<void> {
  set((prev) => ({ ...prev, loading: true, error: null }));
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch {
    if (signal.aborted) return;
    set(() => ({ data: null, loading: false, error: "No se pudo cargar. Revisa tu conexión." }));
    return;
  }
  const body = (await res.json().catch(() => null)) as
    | (T & { error?: { message?: string } })
    | null;
  if (signal.aborted) return;
  if (!res.ok || !body) {
    set(() => ({
      data: null,
      loading: false,
      error: body?.error?.message ?? "No se pudo calcular este bloque.",
    }));
    return;
  }
  set(() => ({ data: body, loading: false, error: null }));
}

/**
 * 019 — Pantalla Resultados.
 *
 * Cada bloque carga por su cuenta: son una veintena de consultas repartidas en
 * cuatro grupos, y en una sola respuesta el más lento retrasaría a los tres
 * rápidos. Así la pantalla pinta en cascada y un bloque roto muestra su propio
 * error sin tumbar el resto.
 */
export function ResultsClient({
  currency,
  agenda,
  today,
  timezone,
}: {
  currency: string;
  agenda: boolean;
  /** Hoy en la zona del negocio (`YYYY-MM-DD`), resuelto en el servidor. */
  today: string;
  timezone: string;
}) {
  const [section, setSection] = useState("resumen");
  const [range, setRange] = useState<Range>(() => defaultRange(today));
  const [sales, setSales] = useState<Block<SalesBlockDto>>(inicial);
  const [ads, setAds] = useState<Block<AdsBlockDto>>(inicial);
  const [bot, setBot] = useState<Block<BotBlockDto>>(inicial);
  const [reminders, setReminders] = useState<Block<ReminderAnalyticsBlockDto>>(inicial);

  useEffect(() => {
    const ctl = new AbortController();
    const q = `from=${range.from}&to=${range.to}`;
    void cargar(`/api/analytics/sales?${q}`, setSales, ctl.signal);
    void cargar(`/api/analytics/ads?${q}`, setAds, ctl.signal);
    void cargar(`/api/analytics/bot?${q}`, setBot, ctl.signal);
    void cargar(`/api/analytics/reminders?${q}`, setReminders, ctl.signal);
    return () => ctl.abort();
  }, [range]);

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-6 sm:py-4">
        <div className="min-w-0">
          <h2 className="text-[17px] font-bold tracking-tight">Resultados</h2>
          <p className="text-xs text-text-3">
            Prospectos únicos, ventas confirmadas y actividad del negocio.
          </p>
        </div>
        <RangePicker value={range} onChange={setRange} today={today} timezone={timezone} />
      </header>

      <nav aria-label="Secciones de resultados" className="flex gap-2 overflow-x-auto border-b px-3 py-2 sm:px-6">
        {([["resumen", "Resumen"], ["ventas", "Ventas"], ["recordatorios", "Renovaciones"], ["anuncios", "Anuncios"], ["agente", "Agente"]] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSection(id)} aria-current={section === id ? "page" : undefined} className={`shrink-0 rounded-md px-3 py-2 text-sm font-medium ${section === id ? "bg-subtle text-foreground" : "text-text-3 hover:bg-subtle"}`}>
            {label}
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 sm:p-6">
        {section === "resumen" && <div className="space-y-4"><p className="text-sm text-text-3">Indicadores principales del periodo seleccionado.</p><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["Ventas", "ventas", sales.data?.kpis.streamingBoxSales.current, "Pedidos confirmados por Streaming Box"], ["Renovaciones", "recordatorios", reminders.data?.renewal.count, "Compras observadas tras un recordatorio"], ["Conversaciones", "anuncios", ads.data?.conversations.current, "Conversaciones iniciadas en el periodo"], ["Escalados", "agente", bot.data?.handoffs.reduce((n, x) => n + x.count, 0), "Conversaciones que pasaron a atención humana"]].map(([title, id, value, hint]) => <button key={String(id)} type="button" onClick={() => setSection(String(id))} className="rounded-lg border border-border bg-card p-4 text-left hover:bg-subtle"><span className="text-sm text-text-3">{title}</span><span className="mt-2 block text-2xl font-semibold">{value ?? "—"}</span><span className="mt-1 block text-xs text-text-3">{hint}</span></button>)}</div></div>}
        {section === "ventas" && <SalesSection {...sales} currency={currency} />}
        {section === "recordatorios" && <RemindersSection {...reminders} />}
        {section === "anuncios" && <AdsSection {...ads} />}
        {section === "agente" && <BotSection {...bot} agenda={agenda} />}
      </div>
    </div>
  );
}
