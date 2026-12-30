import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { whatsappStatusAccountIdsSchema } from "@/server/whatsapp-status-validation";
import {
  getWhatsappRustSnapshot,
  publishWhatsappRustStatus,
  whatsappRustAccountConfigured,
  WhatsappRustError,
} from "@/server/whatsapp-rust/client";
import {
  listWhatsappWebAccounts,
  getWhatsappWebAccount,
  WHATSAPP_RUST_PILOT_ACCOUNT_ID,
} from "@/server/whatsapp-web/accounts";
import {
  publishWhatsappWebStatus,
  whatsappWebEnabled,
  whatsappWebSnapshot,
} from "@/server/whatsapp-web/client";

export const dynamic = "force-dynamic";

const estadoSchema = z.object({
  accountIds: whatsappStatusAccountIdsSchema,
  kind: z.enum(["text", "image", "video"]),
  text: z.string().trim().max(700).optional(),
  backgroundArgb: z.number().int().min(0).max(0xffff_ffff).optional(),
  mimeType: z.string().max(120).optional(),
  caption: z.string().max(700).optional(),
  dataBase64: z.string().max(23_000_000).optional(),
  thumbnailBase64: z.string().max(350_000).optional(),
  durationSeconds: z.number().int().min(1).max(90).optional(),
}).strict().superRefine((body, ctx) => {
  if (body.kind === "text" && !body.text?.trim()) {
    ctx.addIssue({ code: "custom", path: ["text"], message: "Escribe el estado." });
  }
  if (body.kind !== "text") {
    if (!body.dataBase64 || !body.thumbnailBase64) {
      ctx.addIssue({ code: "custom", path: ["dataBase64"], message: "Adjunta el archivo y su vista previa." });
    }
    const mimeValido = body.kind === "image"
      ? body.mimeType === "image/jpeg"
      : body.mimeType === "video/mp4" || body.mimeType === "video/3gpp";
    if (!mimeValido) {
      ctx.addIssue({ code: "custom", path: ["mimeType"], message: "El formato del estado no es compatible." });
    }
  }
  if (body.kind === "video" && !body.durationSeconds) {
    ctx.addIssue({ code: "custom", path: ["durationSeconds"], message: "No se pudo leer la duración del video." });
  }
});

function destinatario(identity: string, phone: string | null): string | null {
  if (/^\d{1,30}@lid$/.test(identity)) return identity;
  const numero = (phone ?? (/^\d{7,15}$/.test(identity) ? identity : "")).replace(/\D/g, "");
  return /^\d{7,15}$/.test(numero) ? numero : null;
}

async function candidatosDeLaLinea(organizationId: string, accountId: string): Promise<string[]> {
  const rows = await getDb().select({
    identity: schema.contact.waIdentity,
    phone: schema.contact.phone,
  }).from(schema.conversation).innerJoin(
    schema.contact,
    and(
      eq(schema.contact.id, schema.conversation.contactId),
      eq(schema.contact.organizationId, organizationId),
    )
  ).where(scoped(
    schema.conversation.organizationId,
    organizationId,
    eq(schema.conversation.whatsappWebAccountId, accountId),
    eq(schema.conversation.channel, "whatsapp"),
    eq(schema.conversation.isTest, false),
    eq(schema.contact.isGroup, false),
    eq(schema.contact.isSystem, false),
  ));
  return [...new Set(rows.map((row) => destinatario(row.identity, row.phone)).filter((value): value is string => Boolean(value)))];
}

function etiquetaDeLinea(accountId: string, stored: string): string {
  return accountId === WHATSAPP_RUST_PILOT_ACCOUNT_ID ? "WhatsApp sin Chromium" : stored;
}

export const GET = withAuth(async (session) => {
  const records = await listWhatsappWebAccounts(session.organizationId);
  const lines = await Promise.all(records.map(async (record) => {
    if (record.connector === "rust") {
      if (!whatsappRustAccountConfigured(record.id, record.phone)) {
        return {
          id: record.id,
          label: etiquetaDeLinea(record.id, record.label),
          phone: record.phone,
          connector: record.connector,
          state: "not_configured",
          error: "El servicio sin Chromium de esta línea aún no está configurado.",
        };
      }
      const snapshot = await getWhatsappRustSnapshot(record.id).catch(() => null);
      return {
        id: record.id,
        label: etiquetaDeLinea(record.id, record.label),
        phone: record.phone,
        connector: record.connector,
        state: snapshot?.state ?? "disconnected",
      };
    }

    const snapshot = whatsappWebSnapshot(record.id, record.phone);
    return {
      id: record.id,
      label: etiquetaDeLinea(record.id, record.label),
      phone: record.phone,
      connector: record.connector,
      state: snapshot.state,
      ...(snapshot.error ? { error: snapshot.error } : {}),
    };
  }));
  return Response.json({ lines });
});

export const POST = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo el administrador puede publicar estados.");
  }
  const body = await parseBody(req, estadoSchema);
  if (!body.ok) return body.response;
  const { accountIds, ...contenido } = body.data;
  const results = await Promise.all(accountIds.map(async (accountId) => {
    try {
      const account = await getWhatsappWebAccount(session.organizationId, accountId);
      if (!account) throw new Error("No se encontró esta línea en la organización.");
      if (account.connector === "rust") {
        if (!whatsappRustAccountConfigured(account.id, account.phone)) {
          throw new Error("El servicio sin Chromium de esta línea no está configurado.");
        }
        const snapshot = await getWhatsappRustSnapshot(account.id).catch(() => null);
        if (snapshot?.state !== "ready") throw new Error("Esta línea ya no está conectada. Actualiza la lista.");
        const candidateRecipients = await candidatosDeLaLinea(session.organizationId, account.id);
        const result = await publishWhatsappRustStatus({ ...contenido, accountId, candidateRecipients });
        return { accountId, label: etiquetaDeLinea(account.id, account.label), ok: true, recipientsCount: result.recipientsCount };
      }

      if (!whatsappWebEnabled()) throw new Error("El transporte WhatsApp Web no está habilitado en el servidor.");
      if (whatsappWebSnapshot(account.id, account.phone).state !== "ready") {
        throw new Error("Esta línea ya no está conectada. Actualiza la lista.");
      }
      await publishWhatsappWebStatus({ ...contenido, organizationId: session.organizationId, accountId });
      return { accountId, label: etiquetaDeLinea(account.id, account.label), ok: true };
    } catch (error) {
      return {
        accountId,
        ok: false,
        error: error instanceof WhatsappRustError || error instanceof Error
          ? error.message
          : "WhatsApp no confirmó la publicación en esta línea.",
      };
    }
  }));

  return Response.json({
    results,
    successCount: results.filter((result) => result.ok).length,
    failureCount: results.filter((result) => !result.ok).length,
  });
});
