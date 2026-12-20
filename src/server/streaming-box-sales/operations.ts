import { createHash } from "node:crypto";
import { and, eq, isNotNull, lt } from "drizzle-orm";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { SendError, sendText } from "@/server/inbox/send";
import { registerChatSale } from "@/server/sales-reminders/record";
import { recordStreamingBoxSaleInTransaction } from "@/server/streaming-box-sales/record";
import { renewSubscription, sellInventory, StreamingBoxProviderError } from "@/server/streaming-box-sales/provider";

type SaleRequest = {
  type: "sale";
  userId: number;
  items: Array<{ accountId: number; platformPriceId: number }>;
};
type RenewalRequest = { type: "renewal"; subscriptionId: number };
type RequestBody = SaleRequest | RenewalRequest;
type OperationInput = {
  organizationId: string;
  actorUserId: string;
  conversationId: string | null;
  idempotencyKey: string;
  request: RequestBody;
};

type OperationState = "requested" | "external_charged" | "sending" | "delivery_unknown" | "message_sent" | "recorded" | "needs_review" | "failed";
type PayloadPurgers = { timers: Map<string, ReturnType<typeof setInterval>> };
const payloadPurgerRuntime = globalThis as typeof globalThis & { __strbxSalesPayloadPurgers?: PayloadPurgers };
const payloadTtlMs = 30 * 60 * 1000;

async function purgeExpiredDeliveryPayloads(organizationId: string) {
  const cutoff = new Date(Date.now() - payloadTtlMs);
  await getDb().update(schema.streamingBoxSalesOperation).set({ deliveryPayload: null }).where(and(
    scoped(schema.streamingBoxSalesOperation.organizationId, organizationId,
      lt(schema.streamingBoxSalesOperation.createdAt, cutoff)),
    isNotNull(schema.streamingBoxSalesOperation.deliveryPayload)
  ));
}

function startPayloadPurger(organizationId: string) {
  const runtime = payloadPurgerRuntime.__strbxSalesPayloadPurgers ??= { timers: new Map() };
  if (runtime.timers.has(organizationId)) return;
  const timer = setInterval(() => {
    void purgeExpiredDeliveryPayloads(organizationId).catch(() => {
      console.error("[streaming-box-sales] no se pudo purgar una entrega cifrada vencida");
    });
  }, 15 * 60 * 1000);
  timer.unref?.();
  runtime.timers.set(organizationId, timer);
}

export type StreamingBoxOperationOutcome = {
  state: OperationState;
  operationId: string;
  message?: string;
  alreadyCompleted?: boolean;
  orderId?: number;
  orderCode?: string;
  total?: number;
  currency?: string;
  newBalance?: number | string | null;
  items?: Array<{
    subscriptionId: number;
    accountId: number;
    platformPriceId: number;
    purchasedPlatformId: number;
    purchasedPlatformName: string;
    deliveredPlatformId: number;
    deliveredPlatformName: string;
    usedFallback: boolean;
    durationDays: number;
  }>;
  deliveryMessage?: string;
  newExpiry?: string;
  messageId?: string;
  reminders?: Array<{ subscriptionId: number; remindOn: string; expiresOn: string }>;
};

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, canonical(child)]));
}

function requestHash(input: OperationInput): string {
  return createHash("sha256").update(JSON.stringify(canonical({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    conversationId: input.conversationId,
    request: input.request,
  }))).digest("hex");
}

function deliveryFrom(row: typeof schema.streamingBoxSalesOperation.$inferSelect): string | null {
  const payload = row.deliveryPayload;
  if (!payload || typeof payload !== "object" || !("cipher" in payload) || !("iv" in payload) || !("tag" in payload)) return null;
  return decryptSecret(payload as { cipher: string; iv: string; tag: string });
}

async function findOperation(organizationId: string, key: string) {
  const [row] = await getDb().select().from(schema.streamingBoxSalesOperation).where(
    scoped(schema.streamingBoxSalesOperation.organizationId, organizationId,
      eq(schema.streamingBoxSalesOperation.idempotencyKey, key))
  ).limit(1);
  return row ?? null;
}

async function createOrResume(input: OperationInput) {
  const db = getDb();
  const hash = requestHash(input);
  const existing = await findOperation(input.organizationId, input.idempotencyKey);
  if (existing) return { row: existing, conflict: existing.requestHash !== hash };
  const now = new Date();
  const id = newId("streamingBoxSalesOperation");
  try {
    await db.insert(schema.streamingBoxSalesOperation).values({
      id,
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
      conversationId: input.conversationId,
      operationType: input.request.type,
      idempotencyKey: input.idempotencyKey,
      requestHash: hash,
      requestJson: input.request,
      status: "requested",
      expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!message.toLowerCase().includes("duplicate") && !message.includes("1062")) throw error;
  }
  const row = await findOperation(input.organizationId, input.idempotencyKey);
  if (!row) throw new Error("No se pudo recuperar la intención de venta guardada.");
  return { row, conflict: row.requestHash !== hash };
}

async function setOperation(
  organizationId: string,
  operationId: string,
  values: Partial<typeof schema.streamingBoxSalesOperation.$inferInsert>
) {
  await getDb().update(schema.streamingBoxSalesOperation)
    .set({ ...values, updatedAt: new Date() })
    .where(scoped(schema.streamingBoxSalesOperation.organizationId, organizationId,
      eq(schema.streamingBoxSalesOperation.id, operationId)));
}

async function storeProviderConfirmation(
  organizationId: string,
  operationId: string,
  values: Partial<typeof schema.streamingBoxSalesOperation.$inferInsert>
) {
  const [updated] = await getDb().update(schema.streamingBoxSalesOperation)
    .set({ ...values, updatedAt: new Date() })
    .where(scoped(schema.streamingBoxSalesOperation.organizationId, organizationId,
      eq(schema.streamingBoxSalesOperation.id, operationId),
      eq(schema.streamingBoxSalesOperation.status, "requested")));
  return updated.affectedRows === 1;
}

function parseResult(row: typeof schema.streamingBoxSalesOperation.$inferSelect) {
  if (!row.resultJson || typeof row.resultJson !== "object") return null;
  return row.resultJson as Record<string, unknown>;
}

function outcomeFrom(row: typeof schema.streamingBoxSalesOperation.$inferSelect, extras: Partial<StreamingBoxOperationOutcome> = {}): StreamingBoxOperationOutcome {
  const result = parseResult(row) ?? {};
  return {
    state: row.status,
    operationId: row.id,
    orderId: Number(result.orderId) || undefined,
    orderCode: typeof result.orderCode === "string" ? result.orderCode : undefined,
    total: Number(result.total) || undefined,
    currency: typeof result.currency === "string" ? result.currency : undefined,
    newBalance: result.newBalance as number | string | null | undefined,
    items: Array.isArray(result.items) ? result.items as StreamingBoxOperationOutcome["items"] : undefined,
    newExpiry: typeof result.newExpiry === "string" ? result.newExpiry : undefined,
    ...extras,
  };
}

async function findCorrelatedMessage(organizationId: string, conversationId: string, operationId: string) {
  const [message] = await getDb().select({ id: schema.message.id }).from(schema.message).where(and(
    eq(schema.message.organizationId, organizationId),
    eq(schema.message.conversationId, conversationId),
    eq(schema.message.saleOperationId, operationId),
    eq(schema.message.direction, "out")
  )).limit(1);
  return message?.id ?? null;
}

async function renewalContext(input: OperationInput) {
  if (input.request.type !== "renewal" || !input.conversationId) {
    throw new Error("La renovación requiere un chat y una suscripción vinculada al cliente.");
  }
  const [sale] = await getDb().select({
    orderId: schema.saleReminder.orderId,
    subscriptionId: schema.saleReminder.subscriptionId,
    accountId: schema.saleReminder.accountId,
    platformPriceId: schema.saleReminder.platformPriceId,
    platformName: schema.saleReminder.platformName,
    durationDays: schema.saleReminder.durationDays,
    expiresOn: schema.saleReminder.expiresOn,
    conversationId: schema.saleReminder.conversationId,
  }).from(schema.saleReminder).where(scoped(schema.saleReminder.organizationId, input.organizationId,
    eq(schema.saleReminder.conversationId, input.conversationId),
    eq(schema.saleReminder.subscriptionId, input.request.subscriptionId))).limit(1);
  if (!sale) throw new Error("Esa suscripción no está asociada a una cuenta vendida a este cliente en el chat actual.");
  return sale;
}

async function callProvider(input: OperationInput, row: typeof schema.streamingBoxSalesOperation.$inferSelect) {
  if (input.request.type === "sale") {
    const result = await sellInventory(input.organizationId, {
      userId: input.request.userId,
      items: input.request.items,
      idempotencyKey: input.idempotencyKey,
    });
    const summary = {
      mode: "sale",
      orderId: result.orderId,
      orderCode: result.orderCode,
      total: Number(result.total),
      currency: result.currency,
      newBalance: result.newBalance,
      items: result.items,
    };
    try {
      await storeProviderConfirmation(input.organizationId, row.id, {
        status: "external_charged",
        externalOrderId: result.orderId,
        externalOrderCode: result.orderCode,
        resultJson: summary,
        deliveryPayload: encryptSecret(result.deliveryMessage),
        leaseUntil: null,
      });
    } catch {
      throw new StreamingBoxProviderError("provider_unavailable", "Streaming Box confirmó la venta, pero el CRM no guardó su resultado. Reintenta esta misma operación para recuperar la respuesta idempotente.", null, true);
    }
    return { summary, deliveryMessage: result.deliveryMessage };
  }

  const target = await renewalContext(input);
  const result = await renewSubscription(input.organizationId, {
    subscriptionId: input.request.subscriptionId,
    idempotencyKey: input.idempotencyKey,
  });
  const expiresOn = /^\d{4}-\d{2}-\d{2}(?:T|$)/.exec(result.newExpiry)?.[0]?.slice(0, 10);
  if (!expiresOn || Number(result.subscriptionId) !== input.request.subscriptionId) {
    throw new StreamingBoxProviderError("invalid_response", "Streaming Box confirmó la renovación con una respuesta incompleta.", null, true);
  }
  const summary = {
    mode: "renewal",
    orderId: result.renewalOrderId,
    orderCode: result.renewalOrderCode,
    total: Number(result.deducted),
    currency: result.currency,
    newBalance: result.newBalance,
    newExpiry: expiresOn,
    renewal: { fromOrderId: target.orderId, expiresOn },
    items: [{
      subscriptionId: target.subscriptionId,
      accountId: target.accountId,
      platformPriceId: target.platformPriceId,
      purchasedPlatformId: 0,
      purchasedPlatformName: target.platformName,
      deliveredPlatformId: 0,
      deliveredPlatformName: target.platformName,
      usedFallback: false,
      durationDays: target.durationDays,
    }],
  };
  try {
    await storeProviderConfirmation(input.organizationId, row.id, {
      status: "external_charged",
      externalOrderId: result.renewalOrderId,
      externalOrderCode: result.renewalOrderCode,
      resultJson: summary,
      deliveryPayload: encryptSecret(result.deliveryMessage),
      leaseUntil: null,
    });
  } catch {
    throw new StreamingBoxProviderError("provider_unavailable", "Streaming Box confirmó la renovación, pero el CRM no guardó su resultado. Reintenta esta misma operación para recuperar la respuesta idempotente.", null, true);
  }
  return { summary, deliveryMessage: result.deliveryMessage };
}

async function recoverProviderDelivery(input: OperationInput) {
  if (input.request.type === "sale") {
    const result = await sellInventory(input.organizationId, {
      userId: input.request.userId,
      items: input.request.items,
      idempotencyKey: input.idempotencyKey,
    });
    return result.deliveryMessage;
  }
  const result = await renewSubscription(input.organizationId, {
    subscriptionId: input.request.subscriptionId,
    idempotencyKey: input.idempotencyKey,
  });
  if (Number(result.subscriptionId) !== input.request.subscriptionId) {
    throw new StreamingBoxProviderError("invalid_response", "La respuesta recuperada no coincide con la suscripción solicitada.", null, true);
  }
  return result.deliveryMessage;
}

async function finalizeChatOperation(input: OperationInput, row: typeof schema.streamingBoxSalesOperation.$inferSelect) {
  const result = parseResult(row);
  if (!result || !input.conversationId || !row.correlatedMessageId) {
    throw new Error("La operación no tiene confirmación completa para registrar la venta.");
  }
  const renewal = result.renewal && typeof result.renewal === "object"
    ? result.renewal as { fromOrderId: number; expiresOn: string }
    : undefined;
  const items = Array.isArray(result.items) ? result.items as NonNullable<StreamingBoxOperationOutcome["items"]> : [];
  const registration = await registerChatSale({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    conversationId: input.conversationId,
    orderId: Number(result.orderId),
    orderCode: String(result.orderCode),
    ...(renewal ? { renewal } : {}),
    items: items.map((item) => ({
      subscriptionId: item.subscriptionId,
      accountId: item.accountId,
      platformPriceId: item.platformPriceId,
      platformName: item.purchasedPlatformName,
      durationDays: item.durationDays,
    })),
  }, async ({ tx }) => {
    const sale = await recordStreamingBoxSaleInTransaction(tx, {
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      orderId: Number(result.orderId),
      orderCode: String(result.orderCode),
      total: Number(result.total),
      currency: String(result.currency),
    });
    if (!sale.ok) throw new Error("El pedido ya aparece vinculado a otra venta.");
    await tx.update(schema.streamingBoxSalesOperation).set({
      status: "recorded",
      correlatedMessageId: row.correlatedMessageId,
      deliveryPayload: null,
      leaseUntil: null,
      updatedAt: new Date(),
    }).where(scoped(schema.streamingBoxSalesOperation.organizationId, input.organizationId,
      eq(schema.streamingBoxSalesOperation.id, row.id)));
  });
  if (!registration.ok) {
    await setOperation(input.organizationId, row.id, { status: "needs_review", leaseUntil: null });
    return { state: "needs_review" as const, operationId: row.id, message: "Streaming Box confirmó el cobro, pero el registro de la venta no coincidió con el cliente. No repitas la operación." };
  }
  const updated = await findOperation(input.organizationId, input.idempotencyKey);
  return outcomeFrom(updated ?? row, {
    state: "recorded",
    alreadyCompleted: false,
    messageId: row.correlatedMessageId,
    reminders: registration.reminders,
  });
}

async function finalizeStandalone(input: OperationInput, row: typeof schema.streamingBoxSalesOperation.$inferSelect) {
  const result = parseResult(row);
  if (!result) throw new Error("Falta el resultado confirmado de la venta.");
  const deliveryMessage = deliveryFrom(row);
  if (!deliveryMessage) {
    await setOperation(input.organizationId, row.id, { status: "needs_review" });
    return { state: "needs_review" as const, operationId: row.id, message: "La venta quedó confirmada, pero la entrega cifrada ya no está disponible." };
  }
  let conflict = false;
  await getDb().transaction(async (tx) => {
    const recorded = await recordStreamingBoxSaleInTransaction(tx, {
      organizationId: input.organizationId,
      orderId: Number(result.orderId),
      orderCode: String(result.orderCode),
      total: Number(result.total),
      currency: String(result.currency),
    });
    if (!recorded.ok) { conflict = true; return; }
    await tx.update(schema.streamingBoxSalesOperation).set({
      status: "recorded",
      deliveryPayload: null,
      updatedAt: new Date(),
    }).where(scoped(schema.streamingBoxSalesOperation.organizationId, input.organizationId,
      eq(schema.streamingBoxSalesOperation.id, row.id)));
  });
  if (conflict) {
    await setOperation(input.organizationId, row.id, { status: "needs_review" });
    return { state: "needs_review" as const, operationId: row.id, message: "La venta quedó confirmada, pero el pedido ya existe con otros datos. No repitas el cobro." };
  }
  return { ...outcomeFrom({ ...row, status: "recorded" }, { alreadyCompleted: false }), deliveryMessage };
}

async function recoverStandaloneDelivery(input: OperationInput) {
  if (input.request.type !== "sale") return undefined;
  try {
    const replay = await sellInventory(input.organizationId, {
      userId: input.request.userId,
      items: input.request.items,
      idempotencyKey: input.idempotencyKey,
    });
    return replay.deliveryMessage;
  } catch {
    // El pedido local ya está registrado. No convertir un fallo de lectura en una nueva venta.
    return undefined;
  }
}

export async function executeStreamingBoxSalesOperation(input: OperationInput): Promise<StreamingBoxOperationOutcome> {
  startPayloadPurger(input.organizationId);
  await purgeExpiredDeliveryPayloads(input.organizationId).catch(() => {
    console.error("[streaming-box-sales] no se pudo purgar una entrega cifrada vencida");
  });
  const { row: initial, conflict } = await createOrResume(input);
  if (conflict) return { state: "needs_review", operationId: initial.id, message: "La clave idempotente ya está asociada a otros datos. Se detuvo el proceso; no repitas la operación hasta revisar su estado." };
  if (initial.status === "recorded") {
    const deliveryMessage = !input.conversationId && !initial.deliveryPayload
      ? await recoverStandaloneDelivery(input)
      : deliveryFrom(initial) ?? undefined;
    return outcomeFrom(initial, {
      alreadyCompleted: true,
      ...(input.conversationId ? { messageId: initial.correlatedMessageId ?? undefined } : { deliveryMessage }),
    });
  }
  if (["needs_review", "delivery_unknown", "failed"].includes(initial.status)) {
    return outcomeFrom(initial, { message: "La operación quedó detenida para evitar un cobro o envío duplicado. Revisa el estado antes de iniciar otra." });
  }

  let row = initial;
  let external: { summary: Record<string, unknown>; deliveryMessage: string } | null = null;
  if (row.status === "requested") {
    try {
      external = await callProvider(input, row);
      row = (await findOperation(input.organizationId, input.idempotencyKey)) ?? row;
    } catch (error) {
      if (error instanceof StreamingBoxProviderError && error.ambiguous) {
        // El mismo token se puede repetir contra la API: su transacción también es idempotente.
        return outcomeFrom(row, { message: error.message });
      }
      if (!(error instanceof StreamingBoxProviderError)) {
        return outcomeFrom(row, { message: "No se pudo guardar el estado de la operación. Reintenta con la misma clave para consultar Streaming Box sin repetir el cobro." });
      }
      await setOperation(input.organizationId, row.id, { status: "failed" });
      return { state: "failed", operationId: row.id, message: error instanceof Error ? error.message : "Streaming Box rechazó la operación." };
    }
  }

  if (!input.conversationId) return finalizeStandalone(input, row);
  if (external) row = (await findOperation(input.organizationId, input.idempotencyKey)) ?? row;

  if (row.status === "sending") {
    const correlated = await findCorrelatedMessage(input.organizationId, input.conversationId, row.id);
    if (correlated) {
      await setOperation(input.organizationId, row.id, { status: "message_sent", correlatedMessageId: correlated, leaseUntil: null });
      row = (await findOperation(input.organizationId, input.idempotencyKey)) ?? row;
    } else if (row.leaseUntil && row.leaseUntil > new Date()) {
      return outcomeFrom(row, { message: "El envío sigue procesándose." });
    } else {
      await setOperation(input.organizationId, row.id, { status: "needs_review", leaseUntil: null });
      return { state: "needs_review", operationId: row.id, message: "No se pudo confirmar si WhatsApp aceptó la entrega. Revisa el chat; el CRM no volverá a enviarla automáticamente." };
    }
  }

  if (row.status === "external_charged") {
    const [reserved] = await getDb().update(schema.streamingBoxSalesOperation).set({
      status: "sending",
      leaseUntil: new Date(Date.now() + 2 * 60 * 1000),
      updatedAt: new Date(),
    }).where(scoped(schema.streamingBoxSalesOperation.organizationId, input.organizationId,
      eq(schema.streamingBoxSalesOperation.id, row.id),
      eq(schema.streamingBoxSalesOperation.status, "external_charged")));
    if (reserved.affectedRows !== 1) {
      const fresh = await findOperation(input.organizationId, input.idempotencyKey);
      return outcomeFrom(fresh ?? row, { message: "La operación ya está siendo procesada." });
    }
    let deliveryMessage = external?.deliveryMessage ?? deliveryFrom(row);
    if (!deliveryMessage) {
      try {
        deliveryMessage = await recoverProviderDelivery(input);
        await setOperation(input.organizationId, row.id, { deliveryPayload: encryptSecret(deliveryMessage) });
      } catch (error) {
        if (error instanceof StreamingBoxProviderError && error.ambiguous) {
          await setOperation(input.organizationId, row.id, { status: "external_charged", leaseUntil: null });
          return outcomeFrom(row, { state: "external_charged", message: `${error.message} No se hizo un segundo cobro.` });
        }
        await setOperation(input.organizationId, row.id, { status: "needs_review", leaseUntil: null });
        return { state: "needs_review", operationId: row.id, message: "El cobro está confirmado, pero la API ya no pudo recuperar el texto de entrega. No se repetirá el cobro ni el envío." };
      }
    }
    try {
      const sent = await sendText({
        conversationId: input.conversationId,
        organizationId: input.organizationId,
        text: deliveryMessage,
        saleOperationId: row.id,
        actorId: input.actorUserId,
      });
      await setOperation(input.organizationId, row.id, {
        status: "message_sent",
        correlatedMessageId: sent.messageId,
        leaseUntil: null,
      });
      row = (await findOperation(input.organizationId, input.idempotencyKey)) ?? row;
    } catch (error) {
      const correlated = await findCorrelatedMessage(input.organizationId, input.conversationId, row.id);
      if (correlated) {
        await setOperation(input.organizationId, row.id, { status: "message_sent", correlatedMessageId: correlated, leaseUntil: null });
        row = (await findOperation(input.organizationId, input.idempotencyKey)) ?? row;
      } else if (error instanceof SendError && ["window_closed", "not_connected", "reconnect_required", "message_limit", "text_too_long", "sandbox_violation"].includes(error.code)) {
        await setOperation(input.organizationId, row.id, { status: "external_charged", leaseUntil: null });
        return outcomeFrom(row, { state: "external_charged", message: error.message });
      } else {
        await setOperation(input.organizationId, row.id, { status: "needs_review", leaseUntil: null });
        return { state: "needs_review", operationId: row.id, message: "Streaming Box confirmó el pedido, pero no se pudo comprobar el envío por WhatsApp. Revisa el chat antes de actuar; no se repetirá el envío." };
      }
    }
  }

  if (row.status === "message_sent") return finalizeChatOperation(input, row);
  return outcomeFrom(row);
}
