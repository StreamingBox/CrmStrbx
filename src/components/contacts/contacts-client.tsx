"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  BotOff,
  Download,
  MessageSquareText,
  Search,
  Send,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import type { ContactDto } from "@/lib/types";
import { ContactNumberLabel } from "@/components/contact-number-label";
import { CountryFlag } from "@/components/country-flag";
import { formatPhone } from "@/lib/utils";
import { ContactAvatar } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SOURCE_LABELS } from "@/server/contact-source";
import { priorityRank } from "@/server/leads/priority";
import { PriorityBadge } from "@/components/pipeline/priority-picker";
import { ImportContactsDialog } from "./import-contacts-dialog";
import { NewContactDialog } from "./new-contact-dialog";
import { StartConversation } from "./start-conversation";
import { GoogleContactsSync } from "./google-contacts-sync";

type ContactPatchResult =
  | {
      ok: true;
      googleNameRestoration?: "not_needed" | "restored" | "failed" | "pending";
    }
  | { ok: false; message: string };

export function ContactsClient({
  googleContactsRedirectUri,
}: {
  googleContactsRedirectUri: string | null;
}) {
  const router = useRouter();
  const [contacts, setContacts] = useState<ContactDto[]>([]);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("all");
  const [stages, setStages] = useState<string[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<ContactDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [escribiendo, setEscribiendo] = useState<ContactDto | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const contactsRequestRef = useRef<AbortController | null>(null);

  // Mismo rescate que en la Bandeja: lo tecleado antes de que hidrate el JS
  // se perdía en silencio. Ver conversation-list.tsx.
  useEffect(() => {
    const typed = inputRef.current?.value ?? "";
    if (typed) setQuery(typed);
  }, []);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/pipeline/stages").catch(() => null);
      if (!res?.ok) return;
      const data = (await res.json()) as { stages: { name: string }[] };
      setStages(data.stages.map((s) => s.name));
    })();
  }, []);

  const refetch = useCallback(async () => {
    contactsRequestRef.current?.abort();
    const controller = new AbortController();
    contactsRequestRef.current = controller;
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (stage !== "all") params.set("stage", stage);
    if (showArchived) params.set("archived", "true");
    setLoadError(null);
    const res = await fetch(`/api/contacts?${params}`, {
      signal: controller.signal,
    }).catch(() => null);
    if (controller.signal.aborted) return;
    if (!res) {
      setLoadError(
        "No se pudo conectar para cargar los contactos. Inténtalo de nuevo."
      );
      return;
    }
    if (!res.ok) {
      setLoadError(
        `No se pudieron cargar los contactos (error ${res.status}). Inténtalo de nuevo.`
      );
      return;
    }
    const data = (await res.json()) as { contacts: ContactDto[] };
    // A quién llamar primero: alta arriba, sin prioridad al final. El orden lo
    // decide esta lista, no el servidor, porque es una preferencia de trabajo y
    // no un dato del contacto.
    setContacts(
      [...data.contacts].sort(
        (a, b) => priorityRank(a.priority ?? null) - priorityRank(b.priority ?? null)
      )
    );
    setLoadError(null);
  }, [query, stage, showArchived]);

  useEffect(() => {
    contactsRequestRef.current?.abort();
    const t = setTimeout(() => void refetch(), 250);
    return () => clearTimeout(t);
  }, [refetch]);

  useEffect(() => () => contactsRequestRef.current?.abort(), []);

  async function patch(
    id: string,
    body: Record<string, unknown>
  ): Promise<ContactPatchResult> {
    const response = await fetch(`/api/contacts/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    if (!response) {
      return {
        ok: false,
        message: "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.",
      };
    }
    const result = (await response.json().catch(() => null)) as {
      contact?: ContactDto;
      error?: { message?: string };
      googleNameRestoration?: "not_needed" | "restored" | "failed" | "pending";
    } | null;
    if (!response.ok) {
      return {
        ok: false,
        message:
          result?.error?.message ??
          `No se pudo guardar el contacto (error ${response.status}). Inténtalo de nuevo.`,
      };
    }
    if (!result?.contact) {
      return {
        ok: false,
        message: "El servidor no confirmó el guardado. Inténtalo de nuevo.",
      };
    }
    void refetch();
    return {
      ok: true,
      ...(result.googleNameRestoration
        ? { googleNameRestoration: result.googleNameRestoration }
        : {}),
    };
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:gap-4 sm:px-6 sm:py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[17px] font-bold tracking-tight">Contactos</h2>
          <Button size="sm" onClick={() => setCreando(true)}>
            <UserPlus className="mr-1.5 h-4 w-4" strokeWidth={1.8} />
            Nuevo contacto
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setImportando(true)}>
            <Upload className="mr-1.5 h-4 w-4" strokeWidth={1.8} />
            Importar
          </Button>
          <Button
            size="sm"
            variant="secondary"
            title="Descargar un CSV listo para importar en Contactos de Google"
            onClick={() => {
              const params = new URLSearchParams();
              if (showArchived) params.set("archived", "true");
              window.location.assign(
                `/api/contacts/export/google${params.size ? `?${params}` : ""}`
              );
            }}
          >
            <Download className="mr-1.5 h-4 w-4" strokeWidth={1.8} />
            Google CSV
          </Button>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:gap-3">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="accent-primary"
            />
            Ver archivados
          </label>
          {stages.length > 0 && (
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value)}
              aria-label="Filtrar por etapa del embudo"
              className="h-9 rounded-md border border-input bg-card px-2 text-sm"
            >
              <option value="all">Toda etapa</option>
              {stages.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
          <div className="relative w-full sm:w-auto">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              ref={inputRef}
              placeholder="Buscar por nombre o teléfono…"
              aria-label="Buscar contacto"
              defaultValue=""
              onChange={(e) => setQuery(e.target.value)}
              className="w-full pl-8 sm:w-72"
            />
          </div>
        </div>
      </header>

      {notice && (
        <div
          role="status"
          className="mx-4 mt-3 rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground sm:mx-6"
        >
          <div className="flex items-start justify-between gap-3">
            <span>{notice}</span>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground"
              aria-label="Cerrar aviso"
              onClick={() => setNotice(null)}
            >
              ×
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        {googleContactsRedirectUri && (
          <GoogleContactsSync redirectUri={googleContactsRedirectUri} />
        )}
        {loadError && (
          <div
            role="alert"
            className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {loadError}
          </div>
        )}
        {contacts.length === 0 ? (
          query.trim() || stage !== "all" ? (
            <EmptyState
              icon={Search}
              className="h-full"
              title="Sin resultados"
              description={
                <>
                  Nadie coincide con
                  {query.trim() ? ` «${query.trim()}»` : ""}
                  {query.trim() && stage !== "all" ? " en" : ""}
                  {stage !== "all" ? ` la etapa «${stage}»` : ""}.
                </>
              }
            />
          ) : (
            <EmptyState
              icon={Users}
              className="h-full"
              title="Sin contactos"
              description="Cada persona que escriba a tu WhatsApp quedará registrada aquí automáticamente."
            />
          )
        ) : (
          <ul className="space-y-2">
            {contacts.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-card px-3 py-3 sm:flex-nowrap sm:gap-x-4 sm:px-4"
              >
                <ContactAvatar name={c.name} seed={c.id} photoUrl={c.profilePhotoUrl} />
                {/* El 60% mínimo es lo que empuja los botones a su propio
                    renglón en el teléfono en vez de exprimir el nombre. */}
                <div className="min-w-[60%] flex-1 sm:min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium">
                      <ContactNumberLabel
                        clientNumber={c.clientNumber}
                        countryFlag={null}
                        name={c.name}
                        isReseller={c.isReseller}
                        resellerNumber={c.resellerNumber}
                      />
                    </span>
                    {c.priority && <PriorityBadge value={c.priority} />}
                    {c.stageName && (
                      <Badge variant="outline">{c.stageName}</Badge>
                    )}
                    {c.archivedAt && (
                      <Badge variant="secondary">Archivado</Badge>
                    )}
                    {c.excludeFromGoogleSync && (
                      <Badge variant="outline">Personal · excluido de Google</Badge>
                    )}
                    {c.aiPaused && (
                      <Badge
                        variant="warning"
                        title="El agente no le responde a este contacto: lo atiendes tú"
                      >
                        <BotOff className="mr-1 h-3 w-3" strokeWidth={1.8} />
                        Sin agente
                      </Badge>
                    )}
                    {/* Solo la fuente que alguien capturó: presentar una
                        deducción como dato la volvería un número inventado en
                        cuanto se cuente por fuente. */}
                    {c.source?.source === "capturada" && (
                      <Badge variant="secondary">
                        {SOURCE_LABELS[c.source.value]}
                      </Badge>
                    )}
                  </div>
                  <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                    <span className="truncate">
                      {c.clientNumber !== null ? `${c.name} · ` : ""}{formatPhone(c.phone)}
                      {c.notes ? ` · ${c.notes.slice(0, 60)}` : ""}
                    </span>
                    <CountryFlag flag={c.countryFlag} />
                  </p>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(c)}
                  >
                    Editar
                  </Button>
                  {/* A quien nunca escribió hay que abrirle la conversación con
                      una plantilla: es regla de Meta, no del CRM. */}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Escribir primero"
                    title="Escribir primero (con plantilla)"
                    onClick={() => setEscribiendo(c)}
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                  <Link href={`/inbox?contact=${c.id}`}>
                    <Button variant="ghost" size="icon" aria-label="Abrir conversación">
                      <MessageSquareText className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={c.archivedAt ? "Desarchivar" : "Archivar"}
                    onClick={() => void patch(c.id, { archived: !c.archivedAt })}
                  >
                    {c.archivedAt ? (
                      <ArchiveRestore className="h-4 w-4" />
                    ) : (
                      <Archive className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {editing && (
        <EditDialog
          contact={editing}
          canExcludeFromGoogle={googleContactsRedirectUri !== null}
          onClose={() => setEditing(null)}
          onSave={async (patchBody) => {
            const result = await patch(editing.id, patchBody);
            if (!result.ok) return result;
            if (patchBody.excludeFromGoogleSync === true) {
              setNotice(
                result.googleNameRestoration === "failed"
                  ? "Contacto marcado como personal y consecutivo liberado. Google no permitió restaurar el nombre; la exclusión quedó activa."
                  : result.googleNameRestoration === "pending"
                    ? "Contacto marcado como personal y consecutivo liberado. La restauración del nombre en Google sigue en segundo plano."
                    : "Contacto marcado como personal. Se excluyó de Google y se liberó su consecutivo."
              );
            } else if (patchBody.excludeFromGoogleSync === false) {
              setNotice("Contacto reactivado para Google; recibirá consecutivo al confirmarse la sincronización.");
            }
            setEditing(null);
            return result;
          }}
        />
      )}

      {escribiendo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Escribir primero"
        >
          <div className="w-full max-w-md rounded-lg border bg-popover p-4 shadow-pop">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h3 className="font-semibold">
                Escribir a {escribiendo.name}
              </h3>
              <Button variant="ghost" size="sm" onClick={() => setEscribiendo(null)}>
                Cerrar
              </Button>
            </div>
            <StartConversation
              contactId={escribiendo.id}
              onStarted={() => {
                const contactId = escribiendo.id;
                setEscribiendo(null);
                // La Bandeja resuelve por CONTACTO (`?contact=`), no por
                // conversación: con `?conversation=` no seleccionaría nada.
                router.push(`/inbox?contact=${contactId}`);
              }}
            />
          </div>
        </div>
      )}

      {importando && (
        <ImportContactsDialog
          onClose={() => setImportando(false)}
          onImported={() => void refetch()}
        />
      )}

      {creando && (
        <NewContactDialog
          onClose={() => setCreando(false)}
          onCreated={() => {
            setCreando(false);
            void refetch();
          }}
          onOpenExisting={(contactId) => {
            setCreando(false);
            router.push(`/inbox?contact=${contactId}`);
          }}
        />
      )}
    </div>
  );
}

function EditDialog({
  contact,
  canExcludeFromGoogle,
  onClose,
  onSave,
}: {
  contact: ContactDto;
  canExcludeFromGoogle: boolean;
  onClose: () => void;
  onSave: (patch: {
    name: string;
    notes: string;
    aiPaused?: boolean;
    excludeFromGoogleSync?: boolean;
  }) => Promise<ContactPatchResult>;
}) {
  const [name, setName] = useState(contact.name);
  const [notes, setNotes] = useState(contact.notes ?? "");
  const [aiPaused, setAiPaused] = useState(contact.aiPaused ?? false);
  const [excludeFromGoogleSync, setExcludeFromGoogleSync] = useState(
    contact.excludeFromGoogleSync ?? false
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function handleSave() {
    if (!name.trim() || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await onSave({
        name: name.trim(),
        notes,
        // Solo si cambió: mandarlo siempre reescribiría el interruptor
        // de la Bandeja cada vez que alguien corrige un nombre.
        ...(aiPaused !== (contact.aiPaused ?? false) ? { aiPaused } : {}),
        ...(canExcludeFromGoogle &&
        excludeFromGoogleSync !== (contact.excludeFromGoogleSync ?? false)
          ? { excludeFromGoogleSync }
          : {}),
      });
      if (!result.ok) setSaveError(result.message);
    } catch {
      setSaveError("No se pudo guardar el contacto. Inténtalo de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-overlay p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-lg border bg-popover p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-4 font-semibold">Editar contacto</h3>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="edit-name">
              Nombre
            </label>
            <Input
              id="edit-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="edit-notes">
              Notas
            </label>
            <Textarea
              id="edit-notes"
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          {/* 027 */}
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={aiPaused}
              onChange={(e) => setAiPaused(e.target.checked)}
              className="mt-0.5 accent-primary"
            />
            <span>
              El agente no le responde
              <span className="block text-[11px] text-text-3">
                Sus mensajes llegan a la Bandeja y los atiendes tú.
              </span>
            </span>
          </label>
          {canExcludeFromGoogle && (
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={excludeFromGoogleSync}
                onChange={(e) => setExcludeFromGoogleSync(e.target.checked)}
                className="mt-0.5 accent-primary"
              />
              <span>
                Contacto personal: excluir de Google
                <span className="block text-[11px] text-text-3">
                  No se copiará ni tendrá consecutivo de cliente o revendedor. El chat queda en la Bandeja; si ya se migró, se restaura el nombre original en Google.
                </span>
              </span>
            </label>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {saveError && (
            <p role="alert" className="mr-auto max-w-[60%] text-xs text-destructive">
              {saveError}
            </p>
          )}
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={!name.trim() || saving}
            aria-busy={saving}
            onClick={() => void handleSave()}
          >
            {saving ? "Guardando…" : "Guardar"}
          </Button>
        </div>
      </div>
    </div>
  );
}
