"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Check, ImagePlus, LoaderCircle, RefreshCw, Send, Smartphone, Type, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Line = { id: string; label: string; phone: string | null; connector: "web" | "rust"; state: string; error?: string };
type FilePayload = { dataBase64: string; thumbnailBase64: string; durationSeconds?: number };
type PublishResult = { accountId: string; label?: string; ok: boolean; recipientsCount?: number; error?: string };

const BACKGROUNDS = [
  { label: "Azul", value: 0xff174b85 },
  { label: "Azul claro", value: 0xff0b7894 },
  { label: "Violeta", value: 0xff69459a },
  { label: "Oscuro", value: 0xff27364a },
];

function mensajeError(value: unknown): string {
  if (typeof value === "object" && value !== null && "error" in value) {
    const error = value.error;
    if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") return error.message;
  }
  return "No se pudo completar la operación.";
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let inicio = 0; inicio < bytes.length; inicio += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(inicio, Math.min(inicio + 0x8000, bytes.length)));
  }
  return btoa(binary);
}

function blobBase64(blob: Blob): Promise<string> {
  return blob.arrayBuffer().then((buffer) => base64(new Uint8Array(buffer)));
}

async function imagenParaEstado(file: File): Promise<FilePayload> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No se pudo preparar la foto.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("No se pudo convertir la foto.")), "image/jpeg", 0.9));
    const thumbnailScale = Math.min(1, 320 / Math.max(canvas.width, canvas.height));
    const thumbnailCanvas = document.createElement("canvas");
    thumbnailCanvas.width = Math.max(1, Math.round(canvas.width * thumbnailScale));
    thumbnailCanvas.height = Math.max(1, Math.round(canvas.height * thumbnailScale));
    thumbnailCanvas.getContext("2d")?.drawImage(canvas, 0, 0, thumbnailCanvas.width, thumbnailCanvas.height);
    const thumbnail = await new Promise<Blob>((resolve, reject) => thumbnailCanvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("No se pudo crear la vista previa.")), "image/jpeg", 0.72));
    return { dataBase64: await blobBase64(data), thumbnailBase64: await blobBase64(thumbnail) };
  } finally {
    bitmap.close();
  }
}

async function miniaturaVideo(file: File): Promise<{ thumbnailBase64: string; durationSeconds: number }> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("No se pudo leer el video."));
    });
    const durationSeconds = Math.ceil(video.duration);
    if (!Number.isFinite(video.duration) || durationSeconds < 1 || durationSeconds > 90) {
      throw new Error("WhatsApp permite publicar videos de hasta 90 segundos.");
    }
    await new Promise<void>((resolve, reject) => {
      video.onseeked = () => resolve();
      video.onerror = () => reject(new Error("No se pudo preparar la vista previa del video."));
      video.currentTime = Math.min(0.5, video.duration / 2);
    });
    const scale = Math.min(1, 320 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return { thumbnailBase64: canvas.toDataURL("image/jpeg", 0.72).split(",")[1] ?? "", durationSeconds };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function WhatsappStatusPublisher() {
  const [lines, setLines] = useState<Line[]>([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [kind, setKind] = useState<"text" | "image" | "video">("text");
  const [text, setText] = useState("");
  const [caption, setCaption] = useState("");
  const [backgroundArgb, setBackgroundArgb] = useState(BACKGROUNDS[0]!.value);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [results, setResults] = useState<PublishResult[]>([]);
  const knownReadyLines = useRef(new Set<string>());
  const selectedLines = useMemo(() => lines.filter((line) => selectedAccountIds.includes(line.id) && line.state === "ready"), [lines, selectedAccountIds]);
  const readyLines = useMemo(() => lines.filter((line) => line.state === "ready"), [lines]);
  const previewUrl = useMemo(() => file ? URL.createObjectURL(file) : null, [file]);

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const refreshLines = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch("/api/settings/whatsapp-status", { cache: "no-store" });
      const payload = await response.json() as { lines?: Line[] };
      if (!response.ok) throw new Error(mensajeError(payload));
      const nextLines = payload.lines ?? [];
      const newlyReady = nextLines.filter((line) => line.state === "ready" && !knownReadyLines.current.has(line.id)).map((line) => line.id);
      const readyIds = new Set(nextLines.filter((line) => line.state === "ready").map((line) => line.id));
      setLines(nextLines);
      setSelectedAccountIds((current) => [
        ...new Set([...current.filter((id) => readyIds.has(id)), ...newlyReady]),
      ]);
      knownReadyLines.current = readyIds;
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudieron cargar las líneas.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshLines();
    const timer = window.setInterval(() => void refreshLines(), 15_000);
    return () => window.clearInterval(timer);
  }, [refreshLines]);

  async function publish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedLines.length === 0) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    setResults([]);
    let requestStarted = false;
    try {
      let media: FilePayload | undefined;
      if (kind !== "text") {
        if (!file) throw new Error("Selecciona una foto o un video.");
        if (file.size > 16 * 1024 * 1024) throw new Error("El archivo no puede superar 16 MB.");
        if (kind === "image") {
          media = await imagenParaEstado(file);
        } else {
          const [dataBase64, thumbnail] = await Promise.all([
            file.arrayBuffer().then((buffer) => base64(new Uint8Array(buffer))),
            miniaturaVideo(file),
          ]);
          media = { dataBase64, ...thumbnail };
        }
      }
      requestStarted = true;
      const response = await fetch("/api/settings/whatsapp-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountIds: selectedLines.map((line) => line.id),
          kind,
          ...(kind === "text" ? { text, backgroundArgb } : {
            mimeType: kind === "image" ? "image/jpeg" : file?.type,
            caption: caption.trim() || undefined,
            ...media,
          }),
        }),
      });
      const payload = await response.json() as { results?: PublishResult[]; successCount?: number; failureCount?: number };
      if (!response.ok) throw new Error(mensajeError(payload));
      const nextResults = payload.results ?? [];
      const succeeded = nextResults.filter((result) => result.ok);
      const failed = nextResults.filter((result) => !result.ok);
      setResults(nextResults);
      setSelectedAccountIds(failed.map((result) => result.accountId));
      if (failed.length === 0) {
        setSuccess(`Estado publicado desde ${succeeded.length} línea${succeeded.length === 1 ? "" : "s"}.`);
      } else if (succeeded.length > 0) {
        setError(`Se publicó desde ${succeeded.length} línea${succeeded.length === 1 ? "" : "s"}; ${failed.length} no confirmaron. Quedaron seleccionadas solo las que fallaron para evitar duplicados.`);
      } else {
        setError("Ninguna línea confirmó la publicación. Revisa los resultados por línea antes de volver a intentarlo.");
      }
      setText("");
      setCaption("");
      setFile(null);
    } catch (reason) {
      if (requestStarted) setSelectedAccountIds([]);
      const message = reason instanceof Error ? reason.message : "No se pudo publicar el estado.";
      setError(requestStarted
        ? `${message} Revisa los estados de WhatsApp antes de intentar de nuevo para evitar duplicados.`
        : message);
    } finally {
      setBusy(false);
    }
  }

  function toggleLine(accountId: string) {
    setSelectedAccountIds((current) => current.includes(accountId)
      ? current.filter((id) => id !== accountId)
      : [...current, accountId]);
  }

  return (
    <Card className="mb-6 max-w-3xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Smartphone className="h-5 w-5" /> Publicar estado de WhatsApp</CardTitle>
        <CardDescription>Publica el mismo texto, foto o video desde varias líneas conectadas en una sola acción.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">Seleccionadas {selectedLines.length} de {readyLines.length} líneas conectadas</p>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={refreshing} onClick={() => void refreshLines()}>
              <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /> Actualizar líneas
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={readyLines.length === 0} onClick={() => setSelectedAccountIds(readyLines.map((line) => line.id))}>
              <Check className="mr-2 h-4 w-4" /> Seleccionar todas
            </Button>
          </div>
        </div>
        {loading ? <p className="text-sm text-muted-foreground">Consultando líneas…</p> : null}
        {!loading && lines.length === 0 ? <p className="text-sm text-muted-foreground">No hay líneas WhatsApp vinculadas en esta organización.</p> : null}
        {lines.length > 0 ? (
          <form className="space-y-4" onSubmit={(event) => void publish(event)}>
            <div className="space-y-2" aria-label="Líneas donde publicar el estado">
              {lines.map((line) => {
                const ready = line.state === "ready";
                const checked = selectedAccountIds.includes(line.id) && ready;
                return (
                  <label key={line.id} className={`flex cursor-pointer items-start gap-3 rounded-md border border-border p-3 ${ready ? "hover:bg-muted/60" : "cursor-not-allowed opacity-65"}`}>
                    <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={checked} disabled={!ready || busy} onChange={() => toggleLine(line.id)} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        <Smartphone className="h-4 w-4 shrink-0" /> {line.label}
                        <span className="text-xs text-muted-foreground">+{line.phone ?? "sin número"}</span>
                        <span className="text-xs text-muted-foreground">· {line.connector === "rust" ? "Sin Chromium" : "WhatsApp Web"}</span>
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {ready ? "Conectada · recibirá el estado" : line.error ?? (line.state === "not_configured" ? "Servicio sin Chromium no configurado" : "No conectada")}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="rounded-md border border-border bg-muted p-3 text-sm text-muted-foreground">
              Una sola publicación envía el mismo estado desde todas las líneas seleccionadas. La privacidad configurada en cada WhatsApp determina quién puede verlo.
            </div>

            <div className="grid grid-cols-3 gap-2">
              <Button type="button" variant={kind === "text" ? "default" : "outline"} onClick={() => { setKind("text"); setFile(null); }}><Type className="mr-2 h-4 w-4" /> Texto</Button>
              <Button type="button" variant={kind === "image" ? "default" : "outline"} onClick={() => { setKind("image"); setFile(null); }}><ImagePlus className="mr-2 h-4 w-4" /> Foto</Button>
              <Button type="button" variant={kind === "video" ? "default" : "outline"} onClick={() => { setKind("video"); setFile(null); }}><Video className="mr-2 h-4 w-4" /> Video</Button>
            </div>

            {kind === "text" ? (
              <div className="space-y-2">
                <label htmlFor="whatsapp-status-text" className="text-sm font-medium">Texto del estado</label>
                <textarea id="whatsapp-status-text" maxLength={700} value={text} onChange={(event) => setText(event.target.value)} rows={4} placeholder="¿Qué quieres compartir?" className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm" />
                <div className="flex items-center gap-2" aria-label="Fondo del estado">
                  {BACKGROUNDS.map((color) => <button key={color.value} type="button" aria-label={color.label} aria-pressed={backgroundArgb === color.value} onClick={() => setBackgroundArgb(color.value)} className="h-7 w-7 rounded-full border-2 border-background ring-1 ring-border aria-pressed:ring-primary" style={{ backgroundColor: `#${color.value.toString(16).slice(2)}` }} />)}
                  <span className="text-xs text-muted-foreground">Fondo · {text.length}/700</span>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="block space-y-1.5 text-sm font-medium">
                  {kind === "image" ? "Foto (máximo 16 MB)" : "Video MP4 o 3GP (hasta 90 s y 16 MB)"}
                  <input type="file" accept={kind === "image" ? "image/jpeg,image/png,image/webp" : "video/mp4,video/3gpp"} onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-background file:px-3 file:py-2 file:text-foreground" />
                </label>
                {previewUrl && kind === "image" ? <Image src={previewUrl} alt="Vista previa del estado" width={320} height={320} unoptimized className="max-h-64 max-w-full rounded-md border object-contain" /> : null}
                {previewUrl && kind === "video" ? <video src={previewUrl} controls className="max-h-64 max-w-full rounded-md border" /> : null}
                <label className="block space-y-1.5 text-sm font-medium">
                  Texto opcional
                  <input value={caption} maxLength={700} onChange={(event) => setCaption(event.target.value)} placeholder="Agrega un texto al estado" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" />
                </label>
              </div>
            )}

            <Button type="submit" disabled={busy || selectedLines.length === 0 || (kind === "text" ? !text.trim() : !file)}>
              {busy ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              {busy ? `Publicando en ${selectedLines.length} líneas…` : `Publicar en ${selectedLines.length} línea${selectedLines.length === 1 ? "" : "s"}`}
            </Button>
          </form>
        ) : null}
        {results.length > 0 ? (
          <ul className="mt-4 space-y-2" aria-label="Resultado por línea">
            {results.map((result) => (
              <li key={result.accountId} className={`rounded-md border p-3 text-sm ${result.ok ? "border-success/40" : "border-destructive/40"}`}>
                <span className="font-medium">{result.label ?? lines.find((line) => line.id === result.accountId)?.label ?? "Línea WhatsApp"}</span>
                {result.ok ? <span className="ml-2 text-success">Publicado{typeof result.recipientsCount === "number" ? ` · ${result.recipientsCount} destinatarios` : ""}</span> : <span className="ml-2 text-destructive">{result.error ?? "No confirmado"}</span>}
              </li>
            ))}
          </ul>
        ) : null}
        {error ? <p className="mt-3 text-sm text-destructive" role="alert">{error}</p> : null}
        {success ? <p className="mt-3 text-sm text-success-text" role="status">{success}</p> : null}
      </CardContent>
    </Card>
  );
}
