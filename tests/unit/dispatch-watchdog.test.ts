import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  automationState: vi.fn(),
  auditAutomation: vi.fn(),
  encolarDespacho: vi.fn(),
  pasarAHumano: vi.fn(),
  conversationWindowPolicy: vi.fn(),
  rows: [] as unknown[][],
  updates: [] as Record<string, unknown>[],
}));

vi.mock("drizzle-orm", async (importOriginal) => ({
  ...await importOriginal<typeof import("drizzle-orm")>(),
  and: (...values: unknown[]) => values,
  desc: (value: unknown) => value,
  eq: (...values: unknown[]) => values,
  gt: (...values: unknown[]) => values,
  inArray: (...values: unknown[]) => values,
  lte: (...values: unknown[]) => values,
  ne: (...values: unknown[]) => values,
  or: (...values: unknown[]) => values,
}));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/db")>(),
  getDb: mocks.getDb,
}));
vi.mock("@/server/dispatch/audit", () => ({
  automationState: mocks.automationState,
  auditAutomation: mocks.auditAutomation,
}));
vi.mock("@/server/dispatch/outbox", () => ({
  encolarDespacho: mocks.encolarDespacho,
  pasarAHumano: mocks.pasarAHumano,
}));
vi.mock("@/server/inbox/window-policy", () => ({
  conversationWindowPolicy: mocks.conversationWindowPolicy,
}));

import { revisarTurnosSinRespuesta } from "@/server/dispatch/watchdog";

const ahora = new Date("2026-12-11T18:00:00.000Z");

function fila(overrides: Record<string, unknown> = {}) {
  return {
    id: "dispatch-root",
    organizationId: "org-fixture",
    conversationId: "conversation-fixture",
    status: "entregado",
    watchdogRootId: "dispatch-root",
    watchdogMessageIds: ["message-inbound"],
    watchdogRetryCount: 0,
    watchdogDueAt: new Date(ahora.getTime() - 1),
    firstMessageAt: new Date(ahora.getTime() - 60_000),
    lastMessageAt: new Date(ahora.getTime() - 60_000),
    ...overrides,
  };
}

function preparar({
  candidate = fila(),
  inboundId = "message-inbound",
  live = [],
  correlated = [],
  previousAssistant = [],
  human = [],
}: {
  candidate?: ReturnType<typeof fila>;
  inboundId?: string;
  live?: unknown[];
  correlated?: unknown[];
  previousAssistant?: unknown[];
  human?: unknown[];
} = {}) {
  mocks.rows = [
    [candidate],
    [{ id: inboundId, type: "text", text: "Necesito ayuda con mi cuenta" }],
    live,
    correlated,
    previousAssistant,
    human,
  ];
  mocks.updates = [];
  mocks.getDb.mockReturnValue({
    select: () => {
      const builder = {
        from: () => builder,
        where: () => builder,
        orderBy: () => builder,
        limit: async () => mocks.rows.shift() ?? [],
      };
      return builder;
    },
    update: () => {
      let patch: Record<string, unknown> = {};
      const builder = {
        set: (value: Record<string, unknown>) => {
          patch = value;
          return builder;
        },
        where: async () => {
          mocks.updates.push(patch);
          return [{ affectedRows: 1 }];
        },
      };
      return builder;
    },
  });
}

describe("vigilancia persistente de turnos sin respuesta", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.automationState.mockResolvedValue({
      reason: null,
      conversation: { channel: "whatsapp", lastInboundAt: ahora },
    });
    mocks.conversationWindowPolicy.mockReturnValue({ open: true });
    mocks.encolarDespacho.mockImplementation(async ({ dispatchId }: { dispatchId: string }) => ({
      id: dispatchId,
      notBefore: ahora,
    }));
  });

  it("reintenta el mismo turno con ID estable y sin marcarlo como reactivación manual", async () => {
    preparar();

    await expect(revisarTurnosSinRespuesta(ahora)).resolves.toBe(1);

    expect(mocks.encolarDespacho).toHaveBeenCalledWith(expect.objectContaining({
      dispatchId: "dispatch-root:retry:1",
      watchdogRootId: "dispatch-root",
      watchdogRetryCount: 1,
      messageIds: ["message-inbound"],
      inmediato: true,
    }));
    expect(mocks.encolarDespacho.mock.calls[0]?.[0]).not.toHaveProperty("replay");
    expect(mocks.updates.at(-1)).toMatchObject({ watchdogRetryCount: 1 });
    expect(mocks.updates.at(-1)?.watchdogDueAt).toBeInstanceOf(Date);
  });

  it("espera si el reintento hijo sigue pendiente", async () => {
    preparar({ live: [{ id: "dispatch-root:retry:1", watchdogRootId: "dispatch-root" }] });

    await revisarTurnosSinRespuesta(ahora);

    expect(mocks.encolarDespacho).not.toHaveBeenCalled();
    expect(mocks.pasarAHumano).not.toHaveBeenCalled();
    expect(mocks.updates.at(-1)?.watchdogDueAt).toBeInstanceOf(Date);
  });

  it("cancela el seguimiento cuando ya existe una respuesta atribuida al turno", async () => {
    preparar({ correlated: [{ id: "message-outbound" }] });

    await revisarTurnosSinRespuesta(ahora);

    expect(mocks.updates.at(-1)).toMatchObject({ watchdogState: "responded", watchdogDueAt: null });
    expect(mocks.encolarDespacho).not.toHaveBeenCalled();
    expect(mocks.pasarAHumano).not.toHaveBeenCalled();
  });

  it("cancela si el cliente ya escribió otro mensaje", async () => {
    preparar({ inboundId: "newer-message" });

    await revisarTurnosSinRespuesta(ahora);

    expect(mocks.updates.at(-1)).toMatchObject({ watchdogState: "cancelled", watchdogDueAt: null });
    expect(mocks.encolarDespacho).not.toHaveBeenCalled();
  });

  it("pasa a atención humana después de dos reintentos fallidos", async () => {
    preparar({ candidate: fila({ watchdogRetryCount: 2 }) });

    await revisarTurnosSinRespuesta(ahora);

    expect(mocks.pasarAHumano).toHaveBeenCalledWith("org-fixture", "conversation-fixture", "sin_respuesta");
    expect(mocks.auditAutomation).toHaveBeenCalledWith("org-fixture", "watchdog_handoff", "conversation-fixture");
    expect(mocks.updates.at(-1)).toMatchObject({ watchdogState: "handed_off", watchdogDueAt: null });
  });
});
