import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Reminder = { subscriptionId: number; remindOn: string; expiresOn: string };
type RegisterMock = (
  input: unknown,
  finalize?: (input: { tx: unknown; reminders: Reminder[] }) => Promise<void>
) => Promise<unknown>;

const state = vi.hoisted(() => ({
  operation: null as Record<string, unknown> | null,
  correlatedMessageId: null as string | null,
  sell: vi.fn(),
  send: vi.fn(),
  register: vi.fn<RegisterMock>(),
  recordSale: vi.fn(),
  getDb: vi.fn(),
  schema: {
    streamingBoxSalesOperation: {
      organizationId: "operation.organizationId",
      idempotencyKey: "operation.idempotencyKey",
      id: "operation.id",
      createdAt: "operation.createdAt",
      deliveryPayload: "operation.deliveryPayload",
      status: "operation.status",
    },
    message: {
      organizationId: "message.organizationId",
      conversationId: "message.conversationId",
      saleOperationId: "message.saleOperationId",
      direction: "message.direction",
      id: "message.id",
    },
  },
}));

vi.mock("drizzle-orm", () => ({
  and: (...conditions: unknown[]) => ({ conditions }),
  eq: (...conditions: unknown[]) => ({ conditions }),
  isNotNull: (column: unknown) => ({ column }),
  lt: (...conditions: unknown[]) => ({ conditions }),
}));
vi.mock("@/lib/db", () => ({ getDb: state.getDb, schema: state.schema }));
vi.mock("@/lib/db/tenant", () => ({ scoped: (...conditions: unknown[]) => ({ conditions }) }));
vi.mock("@/lib/crypto", () => ({
  encryptSecret: (plain: string) => ({ cipher: Buffer.from(plain).toString("base64"), iv: "fixture-iv", tag: "fixture-tag" }),
  decryptSecret: (value: { cipher: string }) => Buffer.from(value.cipher, "base64").toString("utf8"),
}));
vi.mock("@/server/inbox/send", () => ({
  SendError: class SendError extends Error { code = "send_error"; },
  sendText: state.send,
}));
vi.mock("@/server/sales-reminders/record", () => ({ registerChatSale: state.register }));
vi.mock("@/server/streaming-box-sales/record", () => ({
  recordStreamingBoxSaleInTransaction: state.recordSale,
}));
vi.mock("@/server/streaming-box-sales/provider", () => ({
  StreamingBoxProviderError: class StreamingBoxProviderError extends Error {
    constructor(
      readonly code: string,
      message: string,
      readonly status: number | null = null,
      readonly ambiguous = false
    ) { super(message); }
  },
  sellInventory: state.sell,
  renewSubscription: vi.fn(),
}));

import { StreamingBoxProviderError } from "@/server/streaming-box-sales/provider";
import { executeStreamingBoxSalesOperation } from "@/server/streaming-box-sales/operations";

function buildDb() {
  const select = () => {
    let table: unknown;
    const query = {
      from(next: unknown) { table = next; return query; },
      where(_condition: unknown) { return query; },
      limit: async () => {
        if (table === state.schema.message) {
          return state.correlatedMessageId ? [{ id: state.correlatedMessageId }] : [];
        }
        if (table === state.schema.streamingBoxSalesOperation && state.operation) {
          return [{ ...state.operation }];
        }
        return [];
      },
    };
    return query;
  };

  const update = (table: unknown) => ({
    set(values: Record<string, unknown>) {
      return {
      where: async (condition: unknown) => {
          if (table !== state.schema.streamingBoxSalesOperation || !state.operation) {
            return [{ affectedRows: 0 }];
          }
        const guardedProviderConfirmation = values.status === "external_charged"
          && JSON.stringify(condition).includes('"requested"');
        if (guardedProviderConfirmation && state.operation.status !== "requested") {
          return [{ affectedRows: 0 }];
        }
          if (values.deliveryPayload === null && !("status" in values)) {
            const createdAt = state.operation.createdAt;
            if (createdAt instanceof Date && Date.now() - createdAt.getTime() >= 30 * 60 * 1000) {
              state.operation = { ...state.operation, deliveryPayload: null };
            }
            return [{ affectedRows: 1 }];
          }
          if (values.status === "sending" && state.operation.status !== "external_charged") {
            return [{ affectedRows: 0 }];
          }
          state.operation = { ...state.operation, ...values };
          return [{ affectedRows: 1 }];
        },
      };
    },
  });

  return {
    select,
    update,
    insert: () => ({ values: async (values: Record<string, unknown>) => { state.operation = { ...values }; } }),
  };
}

const request = {
  type: "sale" as const,
  userId: 24,
  items: [{ accountId: 81, platformPriceId: 91 }],
};
const input = {
  organizationId: "org_fixture",
  actorUserId: "user_fixture",
  conversationId: "cv_fixture",
  idempotencyKey: "crm-sale:1234567890abcd",
  request,
};
const providerResult = {
  orderId: 901,
  orderCode: "ORD-TEST-901",
  total: 8000,
  currency: "COP",
  newBalance: 12000,
  items: [{
    subscriptionId: 71,
    accountId: 81,
    platformPriceId: 91,
    purchasedPlatformId: 1,
    purchasedPlatformName: "Plataforma de prueba",
    deliveredPlatformId: 1,
    deliveredPlatformName: "Plataforma de prueba",
    usedFallback: false,
    durationDays: 30,
  }],
  deliveryMessage: "Entrega ficticia con credenciales de prueba",
};

describe("ciclo persistente de venta desde un chat", () => {
  beforeEach(() => {
    state.operation = null;
    state.correlatedMessageId = null;
    state.getDb.mockReturnValue(buildDb());
    state.sell.mockReset().mockResolvedValue(providerResult);
    state.send.mockReset().mockResolvedValue({ messageId: "msg_fixture" });
    state.recordSale.mockReset().mockResolvedValue({ ok: true });
    state.register.mockReset().mockImplementation(async (_input, finalize) => {
      if (finalize) await finalize({ tx: buildDb(), reminders: [{ subscriptionId: 71, remindOn: "2026-12-08", expiresOn: "2027-01-10" }] });
      return { ok: true, registered: 1, reminders: [{ subscriptionId: 71, remindOn: "2026-12-08", expiresOn: "2027-01-10" }] };
    });
  });

  afterEach(() => {
    const runtime = globalThis as typeof globalThis & {
      __strbxSalesPayloadPurgers?: { timers: Map<string, ReturnType<typeof setInterval>> };
    };
    for (const timer of runtime.__strbxSalesPayloadPurgers?.timers.values() ?? []) clearInterval(timer);
    delete runtime.__strbxSalesPayloadPurgers;
    vi.clearAllMocks();
  });

  it("cobra una vez, entrega una vez y registra recordatorio y venta antes de cerrar", async () => {
    const first = await executeStreamingBoxSalesOperation(input);

    expect(first.state).toBe("recorded");
    expect(state.sell).toHaveBeenCalledTimes(1);
    expect(state.send).toHaveBeenCalledTimes(1);
    expect(state.send).toHaveBeenCalledWith(expect.objectContaining({
      conversationId: input.conversationId,
      saleOperationId: state.operation?.id,
      text: providerResult.deliveryMessage,
    }));
    expect(state.register).toHaveBeenCalledTimes(1);
    expect(state.recordSale).toHaveBeenCalledTimes(1);
    expect(state.operation).toMatchObject({ status: "recorded", deliveryPayload: null });

    const replay = await executeStreamingBoxSalesOperation(input);
    expect(replay).toMatchObject({ state: "recorded", alreadyCompleted: true, messageId: "msg_fixture" });
    expect(state.sell).toHaveBeenCalledTimes(1);
    expect(state.send).toHaveBeenCalledTimes(1);
  });

  it("reanuda un timeout del proveedor con la misma clave antes de enviar", async () => {
    state.sell
      .mockRejectedValueOnce(new StreamingBoxProviderError("provider_unavailable", "Timeout de prueba", null, true))
      .mockResolvedValueOnce(providerResult);

    const uncertain = await executeStreamingBoxSalesOperation(input);
    expect(uncertain.state).toBe("requested");
    expect(state.send).not.toHaveBeenCalled();

    const resumed = await executeStreamingBoxSalesOperation(input);
    expect(resumed.state).toBe("recorded");
    expect(state.sell).toHaveBeenCalledTimes(2);
    expect(state.sell.mock.calls.map((call) => call[1].idempotencyKey)).toEqual([
      input.idempotencyKey,
      input.idempotencyKey,
    ]);
    expect(state.send).toHaveBeenCalledTimes(1);
  });

  it("no deja que una respuesta idempotente tardía reabra una operación ya entregada", async () => {
    let resolveFirst!: (result: typeof providerResult) => void;
    let resolveLate!: (result: typeof providerResult) => void;
    state.sell
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveLate = resolve; }));

    const firstRequest = executeStreamingBoxSalesOperation(input);
    const lateRequest = executeStreamingBoxSalesOperation(input);
    await vi.waitFor(() => expect(state.sell).toHaveBeenCalledTimes(2));

    resolveFirst(providerResult);
    const first = await firstRequest;
    expect(first.state).toBe("recorded");
    expect(state.operation).toMatchObject({ status: "recorded", deliveryPayload: null });

    resolveLate(providerResult);
    const late = await lateRequest;
    expect(late.state).toBe("recorded");
    expect(state.operation).toMatchObject({ status: "recorded", deliveryPayload: null });
    expect(state.send).toHaveBeenCalledTimes(1);
    expect(state.register).toHaveBeenCalledTimes(1);
    expect(state.recordSale).toHaveBeenCalledTimes(1);
  });

  it("detiene el reintento cuando WhatsApp no confirma y no duplica la entrega", async () => {
    state.send.mockRejectedValue(new Error("resultado de envío incierto"));

    const first = await executeStreamingBoxSalesOperation(input);
    const retry = await executeStreamingBoxSalesOperation(input);

    expect(first.state).toBe("needs_review");
    expect(retry.state).toBe("needs_review");
    expect(state.sell).toHaveBeenCalledTimes(1);
    expect(state.send).toHaveBeenCalledTimes(1);
    expect(state.operation).toMatchObject({ status: "needs_review" });
    expect((state.operation?.deliveryPayload as { cipher: string }).cipher).not.toContain(providerResult.deliveryMessage);
  });
});
