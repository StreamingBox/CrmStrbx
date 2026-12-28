import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import {
  getWhatsappRustSnapshot,
  publishWhatsappRustStatus,
  whatsappRustAccountConfigured,
  WhatsappRustError,
} from "@/server/whatsapp-rust/client";
import { listWhatsappWebAccounts, getWhatsappWebAccount } from "@/server/whatsapp-web/accounts";

export const dynamic = "force-dynamic";

const estadoSchema = z.object({
  accountId: z.string().regex(/^waweb_[a-z0-9]+$/),
  kind: z.enum(["text", "image", "video"]),
  text: z.string().trim().max(700).optional(),
  backgroundArgb: z.number().int().min(0).max(0xffff_ffff).optional(),
  mimeType: z.string().max(120).optional(),
  caption: z.string().max(700).optional(),
  dataBase64: z.string().max(24 * 1024 * 1024).optional(),
  thumbnailBase64: z.string().max(350_000).optional(),
  durationSeconds: z.number().int().min(1).max(90).optional(),
}).strict().superRefine((body, ctx) => {
  if (body.kind === "text" && !body.text?.trim()) {
    ctx.addIssue({ code: "custom", path: ["text"], message: "Escribe el estado." });
  }
  if (body.kind !== "text" && (!body.mimeType || !body.dataBase64 || !body.thumbnailBase64)) {
    ctx.addIssue({ code: "custom", path: ["dataBase64"], message: "Adjunta el archivo y su vista previa." });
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

export const GET = withAuth(async (session) => {
  const records = await listWhatsappWebAccounts(session.organizationId);
  const lines = await Promise.all(records.filter((record) =>
    record.connector === "rust" && whatsappRustAccountConfigured(record.id, record.phone)
  ).map(async (record) => {
    const [snapshot, candidates] = await Promise.all([
      getWhatsappRustSnapshot(record.id).catch(() => null),
      candidatosDeLaLinea(session.organizationId, record.id),
    ]);
    return {
      id: record.id,
      label: record.label,
      phone: record.phone,
      state: snapshot?.state ?? "disconnected",
      candidates: candidates.length,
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
  const account = await getWhatsappWebAccount(session.organizationId, body.data.accountId);
  if (!account || account.connector !== "rust" || !whatsappRustAccountConfigured(account.id, account.phone)) {
    return apiError(404, "line_not_found", "No se encontró una línea WhatsApp sin Chromium configurada.");
  }
  const snapshot = await getWhatsappRustSnapshot(account.id).catch(() => null);
  if (snapshot?.state !== "ready") {
    return apiError(409, "line_not_ready", "La línea debe estar conectada para publicar un estado.");
  }
  const candidateRecipients = await candidatosDeLaLinea(session.organizationId, account.id);
  try {
    const result = await publishWhatsappRustStatus({ ...body.data, candidateRecipients });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return apiError(
      502,
      "status_publish_failed",
      error instanceof WhatsappRustError ? error.message : "No se pudo publicar el estado en WhatsApp."
    );
  }
});
