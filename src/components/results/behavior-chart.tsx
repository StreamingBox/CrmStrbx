"use client";

import type { SalesBlockDto } from "@/lib/analytics";

type Point = SalesBlockDto["series"][number];

function dateLabel(bucket: string) {
  const date = new Date(`${bucket.length === 7 ? `${bucket}-01` : bucket}T00:00:00Z`);
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  }).format(date);
}

export function BehaviorChart({ points }: { points: Point[] }) {
  const max = Math.max(0, ...points.flatMap((point) => [point.newLeads, point.streamingBoxSales]));
  const totalLeads = points.reduce((sum, point) => sum + point.newLeads, 0);
  const totalSales = points.reduce((sum, point) => sum + point.streamingBoxSales, 0);
  const labelEvery = Math.max(1, Math.ceil(points.length / 7));

  return (
    <figure className="min-w-0 rounded-lg border p-4">
      <figcaption className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[13px] font-semibold text-text-2">Comportamiento por periodo</h3>
          <p className="mt-0.5 text-xs text-text-3">Compara números nuevos con ventas confirmadas en Streaming Box.</p>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-brand" />Prospectos nuevos · {totalLeads}</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />Ventas · {totalSales}</span>
        </div>
      </figcaption>

      {max === 0 ? (
        <p className="mt-4 flex h-36 items-center justify-center rounded-md border border-dashed text-sm text-text-3">
          No hay prospectos nuevos ni ventas en este periodo.
        </p>
      ) : (
        <>
          <div className="relative mt-5 h-36" aria-hidden="true">
            <div className="absolute inset-x-0 top-0 border-t border-border" />
            <div className="absolute inset-x-0 top-1/2 border-t border-border/60" />
            <div className="absolute inset-x-0 bottom-0 border-t border-border-strong" />
            <div className="absolute inset-0 flex items-end">
              {points.map((point) => (
                <div key={point.bucket} className="flex h-full min-w-0 flex-1 items-end justify-center gap-px">
                  <div
                    title={`${dateLabel(point.bucket)} · Prospectos nuevos: ${point.newLeads}`}
                    className="w-[38%] max-w-4 rounded-t-sm bg-brand"
                    style={{ height: point.newLeads ? `${Math.max(2, point.newLeads / max * 100)}%` : "0%" }}
                  />
                  <div
                    title={`${dateLabel(point.bucket)} · Ventas Streaming Box: ${point.streamingBoxSales}`}
                    className="w-[38%] max-w-4 rounded-t-sm bg-emerald-500"
                    style={{ height: point.streamingBoxSales ? `${Math.max(2, point.streamingBoxSales / max * 100)}%` : "0%" }}
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="relative mt-1 h-4 text-[10px] text-text-3" aria-hidden="true">
            {points.map((point, index) => index % labelEvery === 0 ? (
              <span key={point.bucket} className="absolute top-0 -translate-x-1/2 whitespace-nowrap" style={{ left: `${points.length <= 1 ? 50 : index / (points.length - 1) * 100}%` }}>
                {dateLabel(point.bucket)}
              </span>
            ) : null)}
          </div>
          <table className="sr-only">
            <caption>Prospectos únicos y ventas confirmadas en el periodo filtrado</caption>
            <thead><tr><th>Fecha</th><th>Prospectos nuevos</th><th>Ventas Streaming Box</th></tr></thead>
            <tbody>{points.map((point) => (
              <tr key={point.bucket}><td>{dateLabel(point.bucket)}</td><td>{point.newLeads}</td><td>{point.streamingBoxSales}</td></tr>
            ))}</tbody>
          </table>
        </>
      )}
    </figure>
  );
}
