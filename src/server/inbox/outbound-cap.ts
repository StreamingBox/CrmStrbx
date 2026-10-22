import { and, count, eq, gt, max, ne } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import type { Channel } from "@/lib/channels";
import { capabilitiesFor } from "@/server/channels/capabilities";

/**
 * 022 — El tope de mensajes de un canal.
 *
 * TikTok acepta hasta 10 mensajes después del último mensaje del cliente, y
 * el undécimo falla con un error de la plataforma que no dice gran cosa. Se
 * cuenta aquí, antes de llamar a nadie, para rechazarlo con un motivo que el
 * operador entienda y un código que un cerebro pueda tratar.
 *
 * No es un límite de velocidad: no se recupera esperando, solo cuando el
 * cliente vuelve a escribir.
 */

/** Pura: ¿cabe un mensaje más? Un canal sin tope siempre dice que sí. */
export function cabeOtroMensaje(channel: Channel, enviados: number): boolean {
  const tope = capabilitiesFor(channel).maxOutboundPerWindow;
  return tope === null || enviados < tope;
}

/**
 * Cuántos mensajes salieron en la conversación desde el último entrante.
 *
 * Cuenta lo que salió de verdad —de una persona o del agente—; un envío
 * fallido no gastó nada en la plataforma.
 */
export async function salientesDesdeElUltimoEntrante(
  organizationId: string,
  conversationId: string
): Promise<number> {
  const db = getDb();
  const inbound = await db
    .select({ lastAt: max(schema.message.createdAt) })
    .from(schema.message)
    .where(
      and(
        eq(schema.message.organizationId, organizationId),
        eq(schema.message.conversationId, conversationId),
        eq(schema.message.direction, "in")
      )
    );
  const lastInbound = inbound[0]?.lastAt;
  const filters = [
    eq(schema.message.organizationId, organizationId),
    eq(schema.message.conversationId, conversationId),
    eq(schema.message.direction, "out"),
    ne(schema.message.status, "failed"),
    ...(lastInbound ? [gt(schema.message.createdAt, lastInbound)] : []),
  ];
  const rows = await db
    .select({ n: count() })
    .from(schema.message)
    .where(and(...filters));
  return Number(rows[0]?.n ?? 0);
}
