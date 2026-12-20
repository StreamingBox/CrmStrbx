import { z } from "zod";

export type DeliveredOrderReference = { orderCode: string; subscriptionId: number };

/** Solo reconoce entregas completas emitidas por el chat. Nunca interpreta mensajes del cliente. */
export function deliveredOrderReference(text: string | null): DeliveredOrderReference | null {
  if (!text || text.length > 30_000) return null;
  const lines = text.split(/\r?\n/);
  const orders = lines.flatMap((line) => {
    const match = /(?:^|\s)Orden:\s*([a-z0-9]+(?:-[a-z0-9]+){2,})\s*$/i.exec(line);
    return match?.[1] ? [match[1].toUpperCase()] : [];
  });
  const ids = lines.flatMap((line) => {
    const match = /(?:^|\s)ID:\s*(\d+)\s*\|/i.exec(line);
    return match?.[1] ? [Number(match[1])] : [];
  });
  if (orders.length !== 1 || ids.length !== 1 || !Number.isSafeInteger(ids[0]) || ids[0]! <= 0) return null;
  if (!/Pedido múltiple \(1 items?\)/i.test(text) && !/Pedido múltiple \(1 item\)/i.test(text)) return null;
  return { orderCode: orders[0]!, subscriptionId: ids[0]! };
}

export const verifiedDeliverySchema = z.object({
  orderId: z.coerce.number().int().positive(),
  purchaseOrderId: z.coerce.number().int().positive(),
  orderCode: z.string().min(1),
  accountId: z.coerce.number().int().positive(),
  platformId: z.coerce.number().int().positive(),
  platformName: z.string().min(1),
  durationId: z.coerce.number().int().positive(),
  days: z.coerce.number().int().positive().max(3660),
  expires_at: z.string().min(10),
  created_at: z.string().min(10),
  status: z.string(),
  currency: z.string().length(3),
});

/** El perfil se muestra únicamente cuando consta en la misma entrega. */
export function deliveredProfileNumber(text: string | null): number | null {
  if (!text || !deliveredOrderReference(text)) return null;
  const match = /(?:^|\s)Perfil:\s*(\d{1,3})(?:\s|$)/i.exec(text);
  return match?.[1] ? Number(match[1]) : null;
}
