import type { MediaInput } from "@/server/inbox/ingest";
import { whatsappWebMessageId } from "./compatibility";

export type DownloadedWebMedia = {
  data: string;
  mimetype: string;
  filename?: string | null;
};

type WebMediaMessage = {
  id: Parameters<typeof whatsappWebMessageId>[0];
  type: string;
  body: string;
  hasMedia: boolean;
  downloadMedia(): Promise<DownloadedWebMedia | undefined>;
};

export function webMediaKind(type: string): MediaInput["kind"] | null {
  if (["image", "video", "document", "sticker"].includes(type)) {
    return type as "image" | "video" | "document" | "sticker";
  }
  return type === "audio" || type === "ptt" ? "audio" : null;
}

/** Si el archivo aún no está listo se conserva el mensaje para reintentarlo. */
export async function incomingWebFile(
  message: WebMediaMessage,
  accountId = "strbx-crm"
): Promise<MediaInput | null> {
  const kind = webMediaKind(message.type);
  if (!kind) return null;
  const pending: MediaInput = {
    kind, waMediaId: null, mimeType: null, fileName: null,
    caption: message.body || null,
    payload: {
      whatsappWebMessageId: whatsappWebMessageId(message.id),
      whatsappWebAccountId: accountId,
    },
    fetchStatus: "pending",
  };
  if (!message.hasMedia) return pending;
  try {
    const downloaded = await message.downloadMedia();
    return downloaded?.data ? availableWebFile(downloaded, pending) : pending;
  } catch {
    // La descarga posterior usa un modelo actualizado; la recepción del
    // mensaje no se descarta por una falla o por metadata aún incompleta.
    return pending;
  }
}

function availableWebFile(file: DownloadedWebMedia, pending: MediaInput): MediaInput {
  return {
    ...pending, mimeType: file.mimetype || null, fileName: file.filename || null,
    fetchStatus: "available", data: Buffer.from(file.data, "base64"),
  };
}

/** Relee el modelo en cada intento, porque media y mensaje sincronizan aparte. */
export async function downloadWebFileWithRetries(
  load: () => Promise<Pick<WebMediaMessage, "hasMedia" | "downloadMedia"> | null>
): Promise<DownloadedWebMedia> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const message = await load();
      const downloaded = message?.hasMedia ? await message.downloadMedia() : undefined;
      if (downloaded?.data) return downloaded;
      lastError = new Error("WhatsApp todavía no entregó el archivo multimedia");
    } catch (error) {
      lastError = error;
    }
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, attempt === 0 ? 500 : 2000));
  }
  throw lastError;
}
