"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { normalizeQuickReplyShortcut } from "@/lib/quick-replies";

type QuickReplyDto = {
  id: string;
  shortcut: string;
  body: string;
  templateBody?: string;
};

export function QuickRepliesClient() {
  const [items, setItems] = useState<QuickReplyDto[] | null>(null);
  const [shortcut, setShortcut] = useState("");
  const [body, setBody] = useState("");
  const [editing, setEditing] = useState<QuickReplyDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/quick-replies").catch(() => null);
    if (!response?.ok) {
      setItems((current) => current ?? []);
      setError("No se pudieron cargar las respuestas rápidas");
      return;
    }
    const data = (await response.json()) as { quickReplies: QuickReplyDto[] };
    setItems(data.quickReplies);
    setError(null);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  function resetForm() {
    setShortcut("");
    setBody("");
    setEditing(null);
    setError(null);
  }

  function beginEdit(item: QuickReplyDto) {
    setEditing(item);
    setShortcut(item.shortcut);
    setBody(item.templateBody ?? item.body);
    setNotice(null);
    setError(null);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!shortcut.trim() || !body.trim()) return;

    setSaving(true);
    setError(null);
    setNotice(null);
    const response = await fetch(
      editing ? `/api/quick-replies/${editing.id}` : "/api/quick-replies",
      {
        method: editing ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ shortcut, body }),
      }
    ).catch(() => null);
    setSaving(false);

    if (!response?.ok) {
      const data = (await response?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "No se pudo guardar la respuesta rápida");
      return;
    }

    setNotice(editing ? "Respuesta rápida actualizada" : "Respuesta rápida creada");
    resetForm();
    await refresh();
  }

  async function remove(item: QuickReplyDto) {
    if (!window.confirm(`¿Eliminar /${item.shortcut}?`)) return;
    setError(null);
    setNotice(null);
    const response = await fetch(`/api/quick-replies/${item.id}`, {
      method: "DELETE",
    }).catch(() => null);
    if (!response?.ok) {
      const data = (await response?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "No se pudo eliminar la respuesta rápida");
      return;
    }
    if (editing?.id === item.id) resetForm();
    setNotice("Respuesta rápida eliminada");
    await refresh();
  }

  const empty = items !== null && items.length === 0;

  return (
    <div className="max-w-3xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Respuestas rápidas de WhatsApp Web</CardTitle>
          <CardDescription>
            Guárdalas en el CRM y úsalas escribiendo <code>/</code> en el chat.
            No se mandan a Meta ni requieren aprobación: al elegir una, su texto
            se inserta en el compositor para que puedas revisarlo antes de enviar.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-md border bg-subtle p-3 text-xs text-muted-foreground">
            Son textos rápidos, no plantillas oficiales de WhatsApp. Se envían
            como un mensaje normal y no cambian las reglas del canal/API.
          </div>

          <form onSubmit={(event) => void save(event)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="quick-reply-shortcut">Atajo</Label>
                <div className="flex h-9 items-center rounded-md border border-input bg-card px-3 text-sm focus-within:ring-2 focus-within:ring-ring">
                  <span className="select-none text-muted-foreground">/</span>
                  <Input
                    id="quick-reply-shortcut"
                    value={shortcut}
                    onChange={(event) =>
                      setShortcut(normalizeQuickReplyShortcut(event.target.value))
                    }
                    placeholder="saludo"
                    maxLength={40}
                    required
                    className="h-full border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Usa letras, números, guion o guion bajo. Ejemplo: <code>/saludo</code>.
                </p>
              </div>
              <div className="flex gap-2">
                {editing && (
                  <Button type="button" variant="outline" onClick={resetForm}>
                    <X className="h-4 w-4" /> Cancelar
                  </Button>
                )}
                <Button type="submit" disabled={saving || !shortcut || !body.trim()}>
                  {editing ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  {saving ? "Guardando…" : editing ? "Guardar cambios" : "Crear respuesta"}
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="quick-reply-body">Texto de respuesta</Label>
                <p className="text-xs text-muted-foreground">Las plataformas vinculadas usan {"{{precio}}"}, {"{{dias}}"} y {"{{plataforma}}"}; /combos admite {"{{combos}}"} para los ejemplos calculados. Cambia las tarifas en <a href="/settings/platform-prices" className="underline">Plataformas y precios</a>.</p>
              <Textarea
                id="quick-reply-body"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="¡Hola! Gracias por escribirnos. ¿En qué te podemos ayudar?"
                maxLength={4000}
                rows={4}
                required
              />
              <p className="text-right text-xs text-muted-foreground">{body.length}/4000</p>
            </div>
          </form>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {notice && <p role="status" className="text-sm text-success-text">{notice}</p>}
        </CardContent>
      </Card>

      <section className="space-y-3" aria-labelledby="quick-replies-title">
        <h2 id="quick-replies-title" className="text-base font-semibold">Tus respuestas rápidas</h2>
        {items === null ? (
          <p className="text-sm text-muted-foreground">Cargando respuestas…</p>
        ) : empty ? (
          <EmptyState
            icon={Plus}
            className="rounded-lg border border-dashed"
            title="Aún no tienes respuestas rápidas"
            description="Crea una arriba. Después podrás invocarla con / en cualquier chat de texto."
          />
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id} className="flex items-start gap-3 rounded-lg border bg-card p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-sm font-semibold">/{item.shortcut}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                    {item.body}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Editar /${item.shortcut}`}
                    onClick={() => beginEdit(item)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Eliminar /${item.shortcut}`}
                    onClick={() => void remove(item)}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
