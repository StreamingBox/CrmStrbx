/** Conserva el menú disponible mientras llega la sección solicitada. */
export function SectionLoading() {
  return (
    <div className="flex h-full flex-col gap-5 p-5 sm:p-8" role="status" aria-live="polite">
      <p className="text-sm text-muted-foreground">Cargando sección…</p>
      <div aria-hidden="true" className="space-y-4 motion-safe:animate-pulse">
        <div className="h-9 w-2/5 rounded-md bg-muted" />
        <div className="h-12 rounded-md border bg-muted/50" />
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="h-16 rounded-xl border bg-muted/50" />
        ))}
      </div>
    </div>
  );
}
