"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, RotateCcw } from "lucide-react";
import { CHAT_THEMES, saveChatTheme, saveChatWallpaper, type ChatThemeId } from "@/lib/chat-appearance";

const MAX_WALLPAPER_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function ChatAppearanceMenu({
  conversationId,
  theme,
  wallpaperUrl,
  onThemeChange,
  onWallpaperChange,
}: {
  conversationId: string;
  theme: ChatThemeId;
  wallpaperUrl: string | null;
  onThemeChange: (theme: ChatThemeId) => void;
  onWallpaperChange: (image: Blob | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const chooseTheme = (next: ChatThemeId) => {
    const saved = saveChatTheme(conversationId, next);
    setError(saved ? null : "El tema se aplicó, pero no se pudo guardar en este navegador.");
    onThemeChange(next);
  };

  const chooseWallpaper = async (file: File | undefined) => {
    if (!file) return;
    if (!IMAGE_TYPES.has(file.type)) {
      setError("Usa una imagen JPG, PNG o WEBP.");
      return;
    }
    if (file.size > MAX_WALLPAPER_BYTES) {
      setError("La imagen debe pesar 5 MB o menos.");
      return;
    }
    try {
      await saveChatWallpaper(conversationId, file);
      if (!mountedRef.current) return;
      onWallpaperChange(file);
      setError(null);
    } catch {
      setError("No se pudo guardar la imagen en este navegador.");
    }
  };

  const removeWallpaper = async () => {
    try {
      await saveChatWallpaper(conversationId, null);
      if (!mountedRef.current) return;
      onWallpaperChange(null);
      setError(null);
    } catch {
      setError("No se pudo quitar el fondo guardado.");
    }
  };

  return (
    <div className="border-b border-border px-3 py-3">
      <p className="mb-2 text-xs font-semibold">Tema del chat</p>
      <div role="radiogroup" aria-label="Color del chat" className="grid grid-cols-3 gap-1.5">
        {CHAT_THEMES.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={theme === option.id}
            aria-label={option.label}
            title={option.label}
            onClick={() => chooseTheme(option.id)}
            className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-md border px-1 text-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${theme === option.id ? "border-primary bg-accent" : "border-border-strong hover:bg-accent"}`}
          >
            <span className="h-3.5 w-3.5 rounded-full border border-black/15" style={{ backgroundColor: option.swatch }} aria-hidden />
            {option.label}
          </button>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <label className="inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full border border-border-strong px-3 text-xs font-semibold hover:bg-accent focus-within:ring-2 focus-within:ring-ring">
          <ImagePlus className="h-4 w-4" aria-hidden />
          Cambiar fondo
          <input
            ref={inputRef}
            className="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Elegir fondo del chat"
            onChange={(event) => {
              void chooseWallpaper(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
        </label>
        {wallpaperUrl && (
          <button type="button" onClick={() => void removeWallpaper()} aria-label="Quitar fondo personalizado" title="Quitar fondo"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border-strong hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <RotateCcw className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
      <p className="mt-1.5 text-[10px] text-text-3">JPG, PNG o WEBP · máximo 5 MB · guardado en este navegador</p>
      {error && <p role="alert" className="mt-2 text-xs text-danger-text">{error}</p>}
    </div>
  );
}
