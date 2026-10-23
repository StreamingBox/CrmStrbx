"use client";

import { useEffect, useState } from "react";
import { Check, Plus } from "lucide-react";
import {
  CONVERSATION_TAG_COLORS,
  CONVERSATION_TAG_STYLES,
} from "@/lib/conversation-tags";
import type { ConversationTagColor, ConversationTagDto } from "@/lib/types";
import { cn } from "@/lib/utils";

const COLOR_LABEL: Record<ConversationTagColor, string> = {
  blue: "Azul",
  green: "Verde",
  amber: "Ámbar",
  red: "Rojo",
  violet: "Violeta",
  gray: "Gris",
};

export function ConversationTags({
  conversationId,
  tags,
  onChanged,
}: {
  conversationId: string;
  tags: ConversationTagDto[];
  onChanged: () => void;
}) {
  const [allTags, setAllTags] = useState<ConversationTagDto[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(tags.map((tag) => tag.id));
  const [name, setName] = useState("");
  const [color, setColor] = useState<ConversationTagColor>("blue");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedKey = tags.map((tag) => tag.id).join("|");

  useEffect(() => {
    setSelectedIds(selectedKey ? selectedKey.split("|") : []);
  }, [conversationId, selectedKey]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch("/api/conversation-tags")
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((data: { tags: ConversationTagDto[] }) => {
        if (!cancelled) setAllTags(data.tags);
      })
      .catch(() => {
        if (!cancelled) setError("No se pudieron cargar las etiquetas.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  async function saveAssignment(nextIds: string[]) {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/conversations/${conversationId}/tags`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tagIds: nextIds }),
      });
      const data = (await response.json().catch(() => null)) as
        | { tags?: ConversationTagDto[]; error?: { message?: string } }
        | null;
      if (!response.ok || !data?.tags) {
        throw new Error(data?.error?.message ?? "No se pudieron guardar las etiquetas.");
      }
      setSelectedIds(data.tags.map((tag) => tag.id));
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudieron guardar las etiquetas.");
    } finally {
      setSaving(false);
    }
  }

  async function createTag() {
    const normalized = name.trim().replace(/\s+/gu, " ");
    if (!normalized) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/conversation-tags", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: normalized, color }),
      });
      const data = (await response.json().catch(() => null)) as
        | { tag?: ConversationTagDto; error?: { message?: string } }
        | null;
      if (!response.ok || !data?.tag) {
        throw new Error(data?.error?.message ?? "No se pudo crear la etiqueta.");
      }
      setAllTags((current) =>
        [...current.filter((tag) => tag.id !== data.tag!.id), data.tag!].sort((a, b) =>
          a.name.localeCompare(b.name, "es")
        )
      );
      setName("");
      await saveAssignment([...selectedIds, data.tag.id]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo crear la etiqueta.");
      setSaving(false);
    }
  }

  return (
    <section className="border-b p-4">
      <p className="kicker mb-3">Etiquetas del chat</p>
      {loading ? (
        <p className="text-xs text-text-3">Cargando etiquetas…</p>
      ) : allTags.length ? (
        <div className="flex flex-wrap gap-1.5">
          {allTags.map((tag) => {
            const selected = selectedIds.includes(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                disabled={saving}
                aria-pressed={selected}
                onClick={() =>
                  void saveAssignment(
                    selected
                      ? selectedIds.filter((id) => id !== tag.id)
                      : [...selectedIds, tag.id]
                  )
                }
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium transition-opacity disabled:opacity-50",
                  CONVERSATION_TAG_STYLES[tag.color],
                  !selected && "opacity-55"
                )}
              >
                {selected && <Check className="h-3 w-3" strokeWidth={2.3} />}
                {tag.name}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-text-3">Aún no hay etiquetas. Crea la primera.</p>
      )}

      <div className="mt-3 flex items-center gap-1.5">
        <input
          value={name}
          maxLength={128}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void createTag();
            }
          }}
          placeholder="Nueva etiqueta"
          aria-label="Nombre de la nueva etiqueta"
          className="min-w-0 flex-1 rounded-md border border-border-strong bg-background px-2.5 py-1.5 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand-soft"
        />
        <select
          value={color}
          onChange={(event) => setColor(event.target.value as ConversationTagColor)}
          aria-label="Color de la etiqueta"
          className="max-w-[92px] rounded-md border border-border-strong bg-background px-1.5 py-1.5 text-xs"
        >
          {CONVERSATION_TAG_COLORS.map((option) => (
            <option key={option} value={option}>
              {COLOR_LABEL[option]}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void createTag()}
          disabled={saving || !name.trim()}
          aria-label="Crear etiqueta"
          title="Crear y asignar etiqueta"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand text-brand-fg hover:bg-brand-hover disabled:opacity-40"
        >
          <Plus className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
      {saving && <p className="mt-1.5 text-[11px] text-text-3">Guardando…</p>}
      {error && <p role="alert" className="mt-1.5 text-[11px] text-destructive">{error}</p>}
    </section>
  );
}
