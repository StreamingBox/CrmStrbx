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

  // Variantes de fallas de servicio observadas en los chats del 6 de noviembre.
  if (/\b(?:no (?:tengo|tenemos) servicio|no (?:me )?da inicio)\b/.test(normalized)) return true;

  const accountObject = /\b(?:cuenta|pantalla|perfil|sesion|plataforma)\b/.test(normalized);
  const accountIssue = /\b(?:problema|problemas|probemos|inconveniente|inconvenientes|bloquead[oa]|desactivad[oa]|perdi (?:la )?informacion|se cerro|no (?:me )?(?:esta funcionando|quiere coger|quiere cojer))\b/.test(normalized);
  if (accountObject && accountIssue) return true;

  // Reportes inequívocos también se atienden aunque el cliente no repita la
  // plataforma en cada mensaje de la conversación.
  const explicitAccessFailure = /\b(?:no (?:puedo|pude|podemos) (?:entrar|ingresar|acceder|iniciar sesion)|no me deja (?:entrar|ingresar|acceder)|(?:solo )?no ingresa|no quiere servir|no (?:me )?esta funcionando|contrasena incorrecta|clave incorrecta|no (?:es|sirve) (?:la )?(?:clave|contrasena)|(?:clave|contrasena) no (?:es|sirve|funciona))\b/.test(normalized);
  if (explicitAccessFailure) return true;

  const technicalIssue =
    /\b(?:(?:ya )?no (?:tengo|tenemos) (?:acceso|entrada) (?:a )?|no (?:puedo|pude|puede|pudo) (?:entrar|ingresar|acceder|iniciar sesion|usar)|no me deja|no (?:me )?(?:abre|carga|sirve)|no funciona|me sale (?:un )?error|me aparece (?:un )?error|me (?:acaba de )?(?:salir|salio|sale|aparece|aparecio) (?:este|el|un) (?:letrero|aviso|mensaje)|problema con|inconveniente|novedad(?:es)?|se (?:me )?salio|se cayo|se bloqueo|me bloqueo|bloque(?:o|ada|ado|aron|ando)|se cerro la sesion|me saco|me pide (?:el )?codigo|codigo de acceso|recuperacion|recuperar (?:la )?cuenta|restablecer (?:la )?(?:clave|contrasena|cuenta))\b/.test(
      normalized
    );
  const platform =
    /\b(?:netflix|disney\+?|prime(?: video)?|amazon(?: prime)?|hbo(?: max)?|max|spotify|youtube|crunchyroll|paramount\+?|apple tv|directv|iptv)\b/.test(
      normalized
    );
  const renewal = /\b(?:reactivar|reactivacion|renovar|renovacion|activar de nuevo)\b/.test(normalized);
  const newPurchase = /\b(?:quiero|quisiera|deseo|necesito)\s+(?:comprar|adquirir|otra cuenta|otra pantalla)\b/.test(normalized);
  if (renewal && platform && !newPurchase) return true;

  // Clientes que explican que ya compraron o tienen una cuenta con nosotros
  // pueden reportar el problema en otra frase del mismo mensaje («ya tengo
  // Netflix con ustedes, pero se bloqueó»). En ese contexto, palabras como
  // «novedad» y «recuperación» son soporte, aunque el motor comercial también
  // reconozca el nombre de la plataforma.
  const existingCustomer =
    /\b(?:ya )?(?:tengo|tenemos|compre|compramos|adquiri|adquirimos|contrate|contratamos|pague|pagamos)\b.{0,100}\b(?:(?:con|de) (?:ustedes|uds)|que compre|que adquiri|que contrate|que pague)\b|\b(?:soy|ya soy) cliente\b/.test(
      normalized
    );

  return ((technicalIssue || /\bdesactivad[oa]\b/.test(normalized)) && platform) || (technicalIssue && existingCustomer);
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
