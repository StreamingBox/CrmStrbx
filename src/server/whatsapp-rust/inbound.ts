import { z } from "zod";

export const MAX_WHATSAPP_RUST_MEDIA_BYTES = 16 * 1024 * 1024;
const MAX_BASE64_LENGTH = 4 * Math.ceil(MAX_WHATSAPP_RUST_MEDIA_BYTES / 3);

const mediaSchema = z.object({
  kind: z.enum(["image", "audio", "video", "document", "sticker", "location", "contacts"]),
  mimeType: z.string().max(200).nullable(),
  fileName: z.string().max(255).nullable(),
  caption: z.string().max(4096).nullable(),
  dataBase64: z.string()
    .min(4)
    .max(MAX_BASE64_LENGTH)
    .nullable(),
  fetchError: z.string().max(200).nullable(),
  payload: z.unknown().optional(),
}).strict().superRefine((media, ctx) => {
  if (["location", "contacts"].includes(media.kind)) {
    if (media.payload == null || media.dataBase64 !== null || media.fetchError !== null) {
      ctx.addIssue({ code: "custom", path: ["payload"], message: "Datos del mensaje estructurado inválidos" });
    }
    return;
  }
  if (media.dataBase64 === null && !media.fetchError) {
    ctx.addIssue({ code: "custom", path: ["fetchError"], message: "Indica por qué no se recibió el archivo" });
  }
  if (media.dataBase64 !== null && media.fetchError !== null) {
    ctx.addIssue({ code: "custom", path: ["fetchError"], message: "Un archivo recibido no puede tener error" });
  }
  if (media.dataBase64 !== null) {
    const data = Buffer.from(media.dataBase64, "base64");
    if (data.byteLength > MAX_WHATSAPP_RUST_MEDIA_BYTES || data.toString("base64") !== media.dataBase64) {
      ctx.addIssue({ code: "custom", path: ["dataBase64"], message: "El archivo no es válido o supera los 16 MB" });
    }
  }
});

export const whatsappRustInboundSchema = z.object({
  accountId: z.string().regex(/^waweb_[a-z0-9]+$|^waweb_rust_pilot$/),
  remoteJid: z.string().regex(/^(?:\d{7,15}@s\.whatsapp\.net|\d{1,30}@lid|[\d-]{5,40}@g\.us)$/),
  phone: z.string().regex(/^\d{7,15}$/).nullable().optional(),
  waMessageId: z.string().min(1).max(256),
  senderName: z.string().max(200),
  timestamp: z.number().int().positive(),
  text: z.string().max(4096).nullable(),
  media: mediaSchema.nullable().default(null),
  fromMe: z.boolean().optional(),
  participant: z.string().regex(/^[\d-]{1,40}@(?:s\.whatsapp\.net|lid)$/).nullable().optional(),
  historical: z.boolean().optional(),
  reply: z.object({
    id: z.string().regex(/^[a-zA-Z0-9-]{1,128}$/),
    participant: z.string().max(80).nullable(),
    text: z.string().max(4096).nullable(),
    fromMe: z.boolean().optional(),
  }).strict().nullable().optional(),
}).strict().superRefine((body, ctx) => {
  if (body.accountId === "waweb_rust_pilot" && body.remoteJid.endsWith("@g.us")) {
    ctx.addIssue({ code: "custom", path: ["remoteJid"], message: "El piloto no admite grupos" });
  }
  if (body.accountId !== "waweb_rust_pilot" && !/^[a-zA-Z0-9-]{1,128}$/.test(body.waMessageId)) {
    ctx.addIssue({ code: "custom", path: ["waMessageId"], message: "Identificador nativo inválido" });
  }
  if (!body.text?.trim() && !body.media) {
    ctx.addIssue({ code: "custom", path: ["text"], message: "El mensaje debe incluir texto o un archivo" });
  }
});

export type WhatsappRustInbound = z.infer<typeof whatsappRustInboundSchema>;
