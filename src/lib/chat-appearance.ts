export const CHAT_THEMES = [
  { id: "classic", label: "Clásico", swatch: "#3a6eb5" },
  { id: "ocean", label: "Océano", swatch: "#1b657e" },
  { id: "violet", label: "Violeta", swatch: "#65439a" },
  { id: "rose", label: "Rosa", swatch: "#a33f65" },
  { id: "green", label: "Verde", swatch: "#176847" },
  { id: "amber", label: "Ámbar", swatch: "#835900" },
] as const;

export type ChatThemeId = (typeof CHAT_THEMES)[number]["id"];

const THEME_KEY = "strbx.chat-theme.v1";
const WALLPAPER_DB = "strbx-chat-appearance";
const WALLPAPER_STORE = "wallpapers";
let wallpaperDb: Promise<IDBDatabase> | null = null;

export function isChatThemeId(value: string | null): value is ChatThemeId {
  return CHAT_THEMES.some((theme) => theme.id === value);
}

function themeKey(conversationId: string) {
  return `${THEME_KEY}:${conversationId}`;
}

export function loadChatTheme(conversationId: string): ChatThemeId {
  try {
    const value = window.localStorage.getItem(themeKey(conversationId));
    return isChatThemeId(value) ? value : "classic";
  } catch {
    return "classic";
  }
}

export function saveChatTheme(conversationId: string, theme: ChatThemeId): boolean {
  try {
    window.localStorage.setItem(themeKey(conversationId), theme);
    return true;
  } catch {
    return false;
  }
}

export function chatThemeVariables(theme: ChatThemeId): Record<string, string> {
  const colors: Partial<Record<ChatThemeId, Record<string, string>>> = {
    ocean: {
      "--bubble-in": "#214a64", "--bubble-in-border": "#33617d", "--bubble-in-text": "#ffffff",
      "--bubble-out": "#1b657e", "--bubble-out-border": "#277f98", "--bubble-out-text": "#ffffff",
    },
    violet: {
      "--bubble-in": "#493663", "--bubble-in-border": "#665083", "--bubble-in-text": "#ffffff",
      "--bubble-out": "#65439a", "--bubble-out-border": "#805bb7", "--bubble-out-text": "#ffffff",
    },
    rose: {
      "--bubble-in": "#673449", "--bubble-in-border": "#85465f", "--bubble-in-text": "#ffffff",
      "--bubble-out": "#a33f65", "--bubble-out-border": "#bd577d", "--bubble-out-text": "#ffffff",
    },
    green: {
      "--bubble-in": "#20513c", "--bubble-in-border": "#326d52", "--bubble-in-text": "#ffffff",
      "--bubble-out": "#176847", "--bubble-out-border": "#26825b", "--bubble-out-text": "#ffffff",
    },
    amber: {
      "--bubble-in": "#624719", "--bubble-in-border": "#816127", "--bubble-in-text": "#ffffff",
      "--bubble-out": "#835900", "--bubble-out-border": "#a87512", "--bubble-out-text": "#ffffff",
    },
  };
  return colors[theme] ?? {};
}

function openWallpaperDb(): Promise<IDBDatabase> {
  if (typeof window === "undefined" || !window.indexedDB) {
    return Promise.reject(new Error("El almacenamiento local de imágenes no está disponible."));
  }
  if (wallpaperDb) return wallpaperDb;
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open(WALLPAPER_DB, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(WALLPAPER_STORE)) {
          request.result.createObjectStore(WALLPAPER_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("No se pudo abrir el almacenamiento local."));
      request.onblocked = () => reject(new Error("Cierra otras pestañas del CRM e intenta de nuevo."));
  }).catch((error: unknown) => {
    wallpaperDb = null;
    throw error;
  });
  wallpaperDb = pending;
  return pending;
}

export async function loadChatWallpaper(conversationId: string): Promise<Blob | null> {
  const db = await openWallpaperDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(WALLPAPER_STORE, "readonly").objectStore(WALLPAPER_STORE).get(conversationId);
    request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
    request.onerror = () => reject(request.error ?? new Error("No se pudo leer el fondo guardado."));
  });
}

export async function saveChatWallpaper(conversationId: string, image: Blob | null): Promise<void> {
  const db = await openWallpaperDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(WALLPAPER_STORE, "readwrite");
    const store = transaction.objectStore(WALLPAPER_STORE);
    if (image) store.put(image, conversationId);
    else store.delete(conversationId);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("No se pudo guardar el fondo."));
    transaction.onabort = () => reject(transaction.error ?? new Error("No se pudo guardar el fondo."));
  });
}
