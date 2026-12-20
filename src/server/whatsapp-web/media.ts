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

/** Registra el mensaje sin esperar a que WhatsApp Web termine de bajar el archivo. */
export function incomingWebFile(
  message: WebMediaMessage,
  accountId = "strbx-crm"
): MediaInput | null {
  const kind = webMediaKind(message.type);
  if (!kind) return null;
  return {
    kind, waMediaId: null, mimeType: null, fileName: null,
    caption: message.body || null,
    payload: {
      whatsappWebMessageId: whatsappWebMessageId(message.id),
      whatsappWebAccountId: accountId,
    },
    fetchStatus: "pending",
  };
}

/** Relee el modelo en cada intento, porque media y mensaje sincronizan aparte. */
export async function downloadWebFileWithRetries(
  load: () => Promise<Pick<WebMediaMessage, "hasMedia" | "downloadMedia"> | null>,
  attempts = 3
): Promise<DownloadedWebMedia> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const message = await load();
      const downloaded = message?.hasMedia ? await message.downloadMedia() : undefined;
      if (downloaded?.data) return downloaded;
      lastError = new Error("WhatsApp todavía no entregó el archivo multimedia");
    } catch (error) {
      lastError = error;
    }
    if (attempt < attempts - 1) await new Promise(resolve => setTimeout(resolve, attempt === 0 ? 500 : 2000));
  }
  throw lastError;
}
