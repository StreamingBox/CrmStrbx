import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

export function jidParaWeb(jid: string): string {
  return jid.replace(/@s\.whatsapp\.net$/, "@c.us");
}

export function idMensajeRust(input: {
  accountId: string; jid: string; id: string; fromMe: boolean; participant?: string | null;
}): string {
  const participant = input.jid.endsWith("@g.us") && !input.fromMe && input.participant
    ? `_${jidParaWeb(input.participant)}` : "";
  return `web:${input.accountId}:${input.fromMe}_${jidParaWeb(input.jid)}_${input.id}${participant}`;
}

export function idNativoWhatsapp(id: string): string | null {
  return /^web:[^:]+:(?:true|false)_[^_]+_([a-zA-Z0-9-]+)(?:_.*)?$/.exec(id)?.[1] ?? null;
}

export type ClaveMensajeWhatsappRust = {
  accountId: string;
  jid: string;
  id: string;
  fromMe: boolean;
  participant: string | null;
};

/** Descompone la referencia CRM sin perder autor ni participante de grupo. */
export function claveMensajeWhatsappRust(waMessageId: string): ClaveMensajeWhatsappRust | null {
  const match = /^web:([^:]+):(true|false)_([^_]+)_([a-zA-Z0-9-]+)(?:_(.+))?$/.exec(waMessageId);
  if (!match?.[1] || !match[2] || !match[3] || !match[4]) return null;
  return {
    accountId: match[1],
    jid: match[3],
    id: match[4],
    fromMe: match[2] === "true",
    participant: match[5] ?? null,
  };
}

export function citaParaRust(id: string, text: string | null) {
  const match = /^web:[^:]+:(true|false)_[^_]+_([a-zA-Z0-9-]+)(?:_(.+))?$/.exec(id);
  if (!match?.[2]) return null;
  return { id: match[2], fromMe: match[1] === "true", participant: match[3] ?? null, text };
}

/** Reutiliza la llave histórica de Chromium, incluidos sus sufijos de participante. */
export async function resolverIdWhatsappRust(input: {
  organizationId: string; accountId: string; jid: string; id: string;
  fromMe: boolean; participant?: string | null; timestamp: number; phone?: string | null;
}): Promise<string> {
  const db = getDb();
  const canonico = idMensajeRust(input);
  const [existente] = await db.select({ id: schema.message.id }).from(schema.message)
    .where(and(eq(schema.message.organizationId, input.organizationId), eq(schema.message.waMessageId, canonico))).limit(1);
  if (existente) return canonico;
  const fecha = new Date(input.timestamp * 1000);
  const desde = new Date(fecha.getTime() - 86_400_000);
  const hasta = new Date(fecha.getTime() + 86_400_000);
  const filas = await db.select({ id: schema.message.waMessageId, phone: schema.contact.phone,
    identity: schema.contact.waIdentity })
    .from(schema.message)
    .innerJoin(schema.conversation, and(
      eq(schema.conversation.id, schema.message.conversationId),
      eq(schema.conversation.organizationId, input.organizationId)
    ))
    .innerJoin(schema.contact, and(eq(schema.contact.id, schema.conversation.contactId),
      eq(schema.contact.organizationId, input.organizationId)))
    .where(and(
      eq(schema.message.organizationId, input.organizationId),
      eq(schema.conversation.whatsappWebAccountId, input.accountId),
      eq(schema.message.direction, input.fromMe ? "out" : "in"),
      sql`coalesce(${schema.message.waTimestamp}, ${schema.message.createdAt}) between ${desde} and ${hasta}`,
      sql`${schema.message.waMessageId} regexp ${`_${input.id}(_|$)`}`
    )).limit(20);
  const matches = filas.flatMap((fila) => {
    if (!fila.id?.startsWith(`web:${input.accountId}:`) || idNativoWhatsapp(fila.id) !== input.id) return [];
    const chat = /^web:[^:]+:(?:true|false)_([^_]+)_/.exec(fila.id)?.[1];
    // Un LID puede ser distinto al número; la dirección y el identificador nativo
    // deben coincidir. Los grupos exigen además el JID exacto.
    const phone = input.phone?.replace(/\D/g, "");
    const phoneGuardado = fila.phone?.replace(/\D/g, "");
    const mismoChat = chat === jidParaWeb(input.jid) || (phone && phoneGuardado === phone &&
      (chat === fila.identity || chat === `${phone}@c.us` || chat?.endsWith("@lid")));
    if (!mismoChat) return [];
    return [fila.id];
  });
  return matches.length === 1 ? matches[0]! : idMensajeRust(input);
}
