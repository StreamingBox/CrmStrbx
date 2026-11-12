"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Pencil, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCop, type PlatformPrice } from "@/lib/platform-prices";

const empty = { name: "", shortcut: "", aliases: "", priceCop: "", durationDays: "30", enabled: true, stockAvailable: false };
export function PlatformPricesClient({ canEdit }: { canEdit: boolean }) {
  const [platforms, setPlatforms] = useState<PlatformPrice[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [automaticStock, setAutomaticStock] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/settings/platform-prices", { cache: "no-store" });
      if (!response.ok) throw new Error("No se pudieron cargar las tarifas");
      const data = await response.json() as { platforms: PlatformPrice[]; automaticStock?: boolean };
      setPlatforms(data.platforms);
      setAutomaticStock(data.automaticStock === true);
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudieron cargar las tarifas"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  function reset() { setEditingId(null); setForm(empty); }
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/settings/platform-prices", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({
        ...(editingId ? { id: editingId } : {}), ...form,
        aliases: form.aliases.split(",").map((value) => value.trim()).filter(Boolean),
        priceCop: Number(form.priceCop), durationDays: Number(form.durationDays),
      }) });
      const data = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(data.error?.message ?? "No se pudo guardar la tarifa");
      reset(); setNotice(automaticStock ? "Plataforma guardada. La disponibilidad se consulta desde el inventario de ventas." : "Plataforma guardada. El stock se actualiza manualmente: comprueba Inventario de ventas y desactiva la casilla cuando se agote."); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar la tarifa"); }
    finally { setBusy(false); }
  }
  async function importReplies() {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/settings/platform-prices", { method: "POST" });
      const data = await response.json() as { imported?: number; error?: { message?: string } };
      if (!response.ok) throw new Error(data.error?.message ?? "No se pudieron importar las tarifas");
      setNotice(`${data.imported ?? 0} plataformas importadas de respuestas rápidas con un precio y duración únicos.`); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudieron importar las tarifas"); }
    finally { setBusy(false); }
  }
  const combo = platforms.filter((platform) => platform.enabled && platform.stockAvailable && selected.includes(platform.id));
  return <div className="max-w-5xl space-y-5">
    <Card><CardHeader><CardTitle>Plataformas y precios</CardTitle><CardDescription>Las respuestas rápidas y los combos consultan estas tarifas. {automaticStock ? "El stock se sincroniza con Inventario de ventas cada minuto. Las lecturas desactualizadas o sin correspondencia no habilitan cotizaciones." : "El agente solo cotiza plataformas con stock confirmado; revisa Inventario de ventas y actualiza aquí su disponibilidad."}</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {canEdit && <Button variant="outline" size="sm" disabled={busy} onClick={() => void importReplies()}><RefreshCw className="h-4 w-4" />Importar respuestas rápidas</Button>}
          <Link className="self-center text-sm text-primary underline" href="/settings/templates">Editar textos de respuesta</Link>
        </div>
        {error && <p role="alert" className="rounded-md border border-destructive bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="rounded-md border bg-subtle p-3 text-sm">{notice}</p>}
        {loading ? <p className="text-sm text-muted-foreground">Cargando tarifas…</p> : !platforms.length ? <p className="text-sm text-muted-foreground">Agrega una plataforma o importa las tarifas de tus respuestas rápidas aprobadas.</p> :
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{platforms.map((platform) => <div key={platform.id} className="min-w-0 rounded-lg border p-4">
            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="break-words font-semibold">{platform.name}</p><p className="text-xs text-muted-foreground">/{platform.shortcut} · {platform.enabled ? "Activa" : "Desactivada"} · {platform.stockSource === "inventory" ? `${platform.stockCount} disponibles` : platform.stockAvailable ? "Stock confirmado" : "Sin stock confirmado"}</p>{platform.stockVerifiedAt && <p className="text-xs text-muted-foreground">Verificado: {new Date(platform.stockVerifiedAt).toLocaleTimeString("es-CO")}</p>}</div>
              {canEdit && <Button variant="ghost" size="icon" aria-label={`Editar ${platform.name}`} onClick={() => { setEditingId(platform.id); setForm({ name: platform.name, shortcut: platform.shortcut, aliases: platform.aliases.join(", "), priceCop: String(platform.priceCop), durationDays: String(platform.durationDays), enabled: platform.enabled, stockAvailable: platform.stockAvailable }); setError(""); setNotice(""); }}><Pencil className="h-4 w-4" /></Button>}
            </div><p className="mt-3 text-lg font-bold">${formatCop(platform.priceCop)} <span className="text-xs font-normal text-muted-foreground">COP · {platform.durationDays} días</span></p>
          </div>)}</div>}
      </CardContent></Card>
    {canEdit && <Card><CardHeader><CardTitle>{editingId ? `Editar ${form.name}` : "Agregar plataforma"}</CardTitle><CardDescription>El atajo identifica su respuesta rápida. Los alias reconocen otras formas de pedirla, separados por comas.</CardDescription></CardHeader><CardContent>
      <form onSubmit={(event) => void save(event)} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="platform-name">Plataforma</Label><Input id="platform-name" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Netflix" /></div>
          <div className="space-y-1.5"><Label htmlFor="platform-shortcut">Atajo</Label><Input id="platform-shortcut" required disabled={!!editingId} maxLength={40} value={form.shortcut} onChange={(e) => setForm({ ...form, shortcut: e.target.value })} placeholder="netflix" /></div>
          <div className="space-y-1.5"><Label htmlFor="platform-price">Precio COP</Label><Input id="platform-price" required type="number" min={1} max={100000000} step={1} value={form.priceCop} onChange={(e) => setForm({ ...form, priceCop: e.target.value })} placeholder="15000" /></div>
          <div className="space-y-1.5"><Label htmlFor="platform-days">Duración en días</Label><Input id="platform-days" required type="number" min={1} max={3660} step={1} value={form.durationDays} onChange={(e) => setForm({ ...form, durationDays: e.target.value })} /></div>
        </div>
        <div className="space-y-1.5"><Label htmlFor="platform-aliases">También se conoce como</Label><Input id="platform-aliases" value={form.aliases} onChange={(e) => setForm({ ...form, aliases: e.target.value })} placeholder="prime, amazon, amazon prime video" /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />Ofrecer esta plataforma automáticamente</label>
        {automaticStock ? <p className="text-sm text-muted-foreground">El stock se obtiene automáticamente del inventario. Editar la tarifa no cambia su disponibilidad.</p> : <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={form.stockAvailable} onChange={(e) => setForm({ ...form, stockAvailable: e.target.checked })} /><span>Stock confirmado en Inventario de ventas<p className="text-xs text-muted-foreground">Se actualiza manualmente. Sin confirmación, el agente no dará precio y te escalará el chat. Desmárcalo cuando se agote.</p></span></label>}
        <div className="flex gap-2"><Button type="submit" disabled={busy}><Plus className="h-4 w-4" />{busy ? "Guardando…" : "Guardar plataforma"}</Button>{editingId && <Button type="button" variant="outline" disabled={busy} onClick={reset}>Cancelar</Button>}</div>
      </form>
    </CardContent></Card>}
    {!!platforms.some((platform) => platform.enabled && platform.stockAvailable) && <Card><CardHeader><CardTitle>Simular combo</CardTitle><CardDescription>El agente suma así las plataformas que tienen stock confirmado.</CardDescription></CardHeader><CardContent className="space-y-4">
      <div className="flex flex-wrap gap-x-5 gap-y-3">{platforms.filter((platform) => platform.enabled && platform.stockAvailable).map((platform) => <label key={platform.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selected.includes(platform.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, platform.id] : selected.filter((id) => id !== platform.id))} />{platform.name}</label>)}</div>
      {!!combo.length && <p className="rounded-lg border bg-subtle p-4 font-semibold">{combo.map((platform) => platform.name).join(" + ")}: ${formatCop(combo.reduce((sum, platform) => sum + platform.priceCop, 0))} COP <span className="text-sm font-normal">{new Set(combo.map((platform) => platform.durationDays)).size === 1 ? `por ${combo[0]?.durationDays} días` : `· ${combo.map((platform) => `${platform.name}: ${platform.durationDays} días`).join("; ")}`}</span></p>}
    </CardContent></Card>}
  </div>;
}
