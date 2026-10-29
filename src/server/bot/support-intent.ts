import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { publish } from "@/server/events/bus";

/** Mensajes sobre una cuenta existente deben pasar a soporte antes de responder. */
export function esSolicitudSoporteCuenta(text: string | null | undefined): boolean {
  if (!text?.trim()) return false;

  const normalized = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es");

  const explicitAccountId =
    /\b(?:id|identificador)\s+(?:de\s+)?cuenta\b/.test(normalized);
  if (explicitAccountId) return true;

  const accountHelp =
    /\b(?:ayuda|soporte)\b.{0,40}\b(?:mi|la|esta|su)?\s*cuenta\b|\bcuenta\b.{0,40}\b(?:ayuda|soporte)\b/.test(
      normalized
    );
  if (accountHelp) return true;

  const technicalIssue =
    /\b(?:(?:ya )?no (?:tengo|tenemos) (?:acceso|entrada) (?:a )?|no (?:puedo|puede|pudo) (?:entrar|ingresar|acceder|iniciar sesion)|no me deja|no funciona|me sale (?:un )?error|me aparece (?:un )?error|problema con|se salio|se cayo|se cerro la sesion|me saco|me pide (?:el )?codigo|codigo de acceso)\b/.test(
      normalized
    );
  const platform =
    /\b(?:netflix|disney\+?|prime video|amazon prime|hbo max|spotify|youtube|crunchyroll|paramount\+?|apple tv|directv|iptv)\b/.test(
      normalized
    );

  return technicalIssue && platform;
}

/** Pausa con motivo soporte; también se usa al enviar como protección de carrera. */
export async function pausarPorSoporteDeCuenta(input: {
  organizationId: string;
  conversationId: string;
  inboundText?: string | null;
}): Promise<boolean> {
  let inboundText = input.inboundText;
  if (inboundText === undefined) {
    const db = getDb();
    const latestInbound = await db
      .select({ text: schema.message.text })
      .from(schema.message)
      .where(
        and(
          eq(schema.message.organizationId, input.organizationId),
          eq(schema.message.conversationId, input.conversationId),
          eq(schema.message.direction, "in")
        )
      )
      .orderBy(desc(schema.message.createdAt))
      .limit(1);
    inboundText = latestInbound[0]?.text;
  }

  if (!esSolicitudSoporteCuenta(inboundText)) return false;

  const now = new Date();
  const [result] = await getDb()
    .update(schema.conversation)
    .set({
      aiEnabled: false,
      handoffAt: now,
      handoffReason: "soporte",
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.conversation.organizationId, input.organizationId),
        eq(schema.conversation.id, input.conversationId),
        eq(schema.conversation.aiEnabled, true),
        isNull(schema.conversation.handoffAt)
      )
    );

  if (result.affectedRows === 1) {
    publish(input.organizationId, {
      type: "conversation.updated",
      data: { conversation: { id: input.conversationId } },
    });
  }

  return true;
}
