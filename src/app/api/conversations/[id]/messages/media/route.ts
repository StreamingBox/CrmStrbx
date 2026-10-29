import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getConversation } from "@/server/inbox/queries";
import { SendError, sendMediaMessage } from "@/server/inbox/send";
import { MediaValidationError } from "@/server/whatsapp/media";
import { importedStickerFile } from "@/server/whatsapp/stickers";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const SEND_ERROR_STATUS: Record<SendError["code"], number> = {
  sandbox_violation: 403,
  not_connected: 409,
  reconnect_required: 409,
  window_closed: 409,
  message_limit: 409,
  text_too_long: 422,
  meta_error: 422,
  meta_unavailable: 503,
  whatsapp_web_error: 502,
  reply_unavailable: 409,
  upload_failed: 502,
};

/**
 * 008 — Envía un adjunto de archivo por la conversación (multipart):
 * `file` (binario, requerido) + `caption` (opcional). La validación de tipo y
 * tamaño ocurre ANTES de tocar Graph (413/415 con el límite en el mensaje).
 */
export const POST = withAuth(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const conv = await getConversation(session.organizationId, id);
  if (!conv) return apiError(404, "not_found", "Conversación no encontrada");

  let form: FormData | null;
  let replyToMessageId: string | undefined;
  if (req.headers.get("content-type")?.includes("application/json")) {
    const body = await parseBody(req, z.object({
      stickerAssetId: z.string().regex(/^[\w-]{1,64}$/),
      replyToMessageId: z.string().trim().min(1).max(160).optional(),
    }));
    if (!body.ok) return body.response;
    replyToMessageId = body.data.replyToMessageId;
    const sticker = await importedStickerFile(session.organizationId, body.data.stickerAssetId);
    if (!sticker) return apiError(404, "sticker_not_found", "Ese sticker no está disponible en tu biblioteca");
    form = new FormData();
    form.set("file", new File([new Uint8Array(sticker.data)], sticker.fileName, { type: sticker.mimeType }));
    form.set("asSticker", "true");
  } else {
    form = await req.formData().catch(() => null);
  }
  if (!form) {
    return apiError(400, "invalid", "Se esperaba multipart/form-data");
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return apiError(422, "invalid", "Falta el archivo (campo `file`)");
  }
  if (file.size > 100 * 1024 * 1024) return apiError(413, "too_large", "El archivo excede 100 MB");
  const captionRaw = form.get("caption");
  const caption =
    typeof captionRaw === "string" && captionRaw.trim()
      ? captionRaw.trim().slice(0, 1024)
      : undefined;
  const sendAsSticker = form.get("asSticker") === "true";

  const data = Buffer.from(await file.arrayBuffer());

  try {
    const result = await sendMediaMessage({
      conversationId: id,
      organizationId: session.organizationId,
      file: {
        data,
        mimeType:
          file.type ||
          (/\.webp$/i.test(file.name) ? "image/webp" : "application/octet-stream"),
        fileName: file.name || undefined,
      },
      caption: sendAsSticker ? undefined : caption,
      sendAsSticker,
      replyToMessageId,
    });
    return Response.json({ messageId: result.messageId }, { status: 201 });
  } catch (err) {
    if (err instanceof MediaValidationError) {
      return apiError(
        err.code === "too_large" ? 413 : 415,
        err.code,
        err.message
      );
    }
    if (err instanceof SendError) {
      return apiError(SEND_ERROR_STATUS[err.code], err.code, err.message);
    }
    throw err;
  }
});
