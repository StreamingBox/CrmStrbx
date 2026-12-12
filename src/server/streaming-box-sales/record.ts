import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";

export type ConfirmedStreamingBoxSale = {
  organizationId: string;
  conversationId?: string | null;
  orderId: number;
  orderCode: string;
  total: number;
  currency: string;
};

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Guarda una venta ya confirmada por la API. Repetir el registro es seguro. */
export async function recordStreamingBoxSale(input: ConfirmedStreamingBoxSale) {
  return getDb().transaction((tx) => recordStreamingBoxSaleInTransaction(tx, input));
}

export async function recordStreamingBoxSaleInTransaction(
  tx: Transaction,
  input: ConfirmedStreamingBoxSale
) {
  const totalCents = Math.round(input.total * 100);
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0 || totalCents > 2_147_483_647) {
    throw new Error("El total de Streaming Box no cabe en el registro de ventas");
  }

  const now = new Date();
  await tx
    .insert(schema.streamingBoxSale)
    .values({
      id: newId("streamingBoxSale"),
      organizationId: input.organizationId,
      conversationId: input.conversationId ?? null,
      orderId: input.orderId,
      orderCode: input.orderCode,
      totalCents,
      currency: input.currency,
      soldAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .onDuplicateKeyUpdate({ set: { updatedAt: now } });

  const [stored] = await tx
    .select({
      conversationId: schema.streamingBoxSale.conversationId,
      orderCode: schema.streamingBoxSale.orderCode,
      totalCents: schema.streamingBoxSale.totalCents,
      currency: schema.streamingBoxSale.currency,
    })
    .from(schema.streamingBoxSale)
    .where(
      scoped(
        schema.streamingBoxSale.organizationId,
        input.organizationId,
        eq(schema.streamingBoxSale.orderId, input.orderId)
      )
    )
    .limit(1);

  if (
    !stored ||
    stored.orderCode !== input.orderCode ||
    stored.totalCents !== totalCents ||
    stored.currency !== input.currency ||
    (stored.conversationId && input.conversationId && stored.conversationId !== input.conversationId)
  ) {
    return { ok: false as const, reason: "sale_conflict" as const };
  }

  if (!stored.conversationId && input.conversationId) {
    await tx
      .update(schema.streamingBoxSale)
      .set({ conversationId: input.conversationId, updatedAt: new Date() })
      .where(
        scoped(
          schema.streamingBoxSale.organizationId,
          input.organizationId,
          eq(schema.streamingBoxSale.orderId, input.orderId)
        )
      );
  }

  return { ok: true as const };
}
