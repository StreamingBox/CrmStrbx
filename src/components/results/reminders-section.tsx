"use client";

import type { ReminderAnalyticsBlockDto, ReminderOutcomeDto } from "@/lib/analytics";
import { BarChart } from "./bar-chart";
import { Rate, Section, Subhead } from "./section";

function OutcomeCard({
  label,
  outcome,
}: {
  label: string;
  outcome: ReminderOutcomeDto;
}) {
  return (
    <div className="min-w-0 rounded-md border bg-subtle px-3 py-2.5">
      <p className="text-xs font-medium text-text-2">{label}</p>
      <p className="mt-0.5 truncate text-xl font-semibold">{outcome.count}</p>
      <p className="mt-1 text-xs text-text-3">
        Tasa: <Rate rate={outcome.rate} unit="avisos evaluados" />
      </p>
      {outcome.pending > 0 && (
        <p className="mt-1 text-[11px] text-text-3">
          {outcome.pending} {outcome.pending === 1 ? "aviso sigue" : "avisos siguen"} en seguimiento
        </p>
      )}
    </div>
  );
}

export function RemindersSection({
  data,
  loading,
  error,
}: {
  data: ReminderAnalyticsBlockDto | null;
  loading: boolean;
  error: string | null;
}) {
  return (
    <Section
      id="recordatorios"
      title="Recordatorios y renovaciones"
      hint="Cuántos avisos enviados reciben respuesta, terminan en una nueva compra o se omiten por estado del pedido."
      loading={loading}
      error={error}
      hasData={!!data}
      empty={!!data?.empty}
      emptyText="No hay recordatorios enviados en este periodo."
    >
      {data && (
        <div className="space-y-5">
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4 sm:gap-3">
            <div className="min-w-0 rounded-md border bg-subtle px-3 py-2.5">
              <p className="text-xs font-medium text-text-2">Recordatorios enviados</p>
              <p className="mt-0.5 text-xl font-semibold">{data.sent}</p>
              <p className="mt-1 text-[11px] text-text-3">En el rango seleccionado</p>
            </div>
            <OutcomeCard label="Respondieron dentro de 7 días" outcome={data.response} />
            <OutcomeCard label="Renovaron dentro de 30 días" outcome={data.renewal} />
            <div className="min-w-0 rounded-md border border-warning-soft bg-warning-tint px-3 py-2.5">
              <p className="text-xs font-medium text-warning-text">Omitidos: pedido no disponible</p>
              <p className="mt-0.5 truncate text-xl font-semibold">{data.notSentUnavailable}</p>
              <p className="mt-1 text-[11px] text-text-3">La API confirmó que el pedido no está activo</p>
            </div>
          </div>

          {data.platforms.length > 0 && (
            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <Subhead>Respuestas por plataforma</Subhead>
                <BarChart
                  items={data.platforms.map((platform) => ({
                    key: platform.key,
                    label: `${platform.label} · ${platform.response.successes}/${platform.response.evaluated} evaluables`,
                    count: platform.response.successes,
                  }))}
                  emptyText="Aún no hay avisos con 7 días completos para evaluar respuestas."
                />
              </div>
              <div>
                <Subhead>Renovaciones por plataforma</Subhead>
                <BarChart
                  items={data.platforms.map((platform) => ({
                    key: platform.key,
                    label: `${platform.label} · ${platform.renewal.successes}/${platform.renewal.evaluated} evaluables`,
                    count: platform.renewal.successes,
                  }))}
                  emptyText="Aún no hay avisos con 30 días completos para evaluar renovaciones."
                />
              </div>
            </div>
          )}

          <p className="text-[11px] text-text-3">
            Se cuenta una respuesta entrante en el mismo chat hasta 7 días después del aviso, y una nueva orden de la misma plataforma en ese chat hasta 30 días después. Los pedidos expirados, cancelados, pendientes o ausentes en la API se omiten. Si la consulta falla o el pedido no se puede verificar, no se envía y queda para revisión. Las tasas usan solo avisos enviados que ya completaron cada plazo; los recientes siguen en seguimiento.
          </p>
        </div>
      )}
    </Section>
  );
}
