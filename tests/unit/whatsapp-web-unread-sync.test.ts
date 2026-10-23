import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SQL } from "drizzle-orm";
import { MySqlDialect } from "drizzle-orm/mysql-core";

const { getDb, publish } = vi.hoisted(() => ({
  getDb: vi.fn(),
  publish: vi.fn(),
}));

vi.mock("@/lib/db", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/db")>();
  return { ...original, getDb };
});
vi.mock("@/server/events/bus", () => ({ publish }));

const { syncWhatsappWebUnreadCount } = await import("@/server/inbox/ingest");
const dialect = new MySqlDialect();
const whereClauses: SQL[] = [];
const updateValues: Record<string, unknown>[] = [];
const updateWhere = vi.fn().mockResolvedValue([]);

function setupDb(results: unknown[][]) {
  getDb.mockReturnValue({
    select: () => {
      const query: Record<string, (...args: never[]) => unknown> = {};
      query.from = () => query;
      query.innerJoin = () => query;
      query.where = (where: SQL) => {
        whereClauses.push(where);
        return query;
      };
      query.limit = () => Promise.resolve(results.shift() ?? []);
      return query;
    },
    update: () => ({
      set: (values: Record<string, unknown>) => {
        updateValues.push(values);
        return { where: updateWhere };
      },
    }),
  });
}

const input = {
  organizationId: "org_1",
  whatsappWebAccountId: "linea_1",
  identity: "27947973005491@lid",
  phone: "573152485340",
  isGroup: false,
  unreadCount: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  whereClauses.length = 0;
  updateValues.length = 0;
});

describe("sincronización del contador leído de WhatsApp Web", () => {
  it("pone el hilo CRM en leído y publica la actualización en tiempo real", async () => {
    setupDb([[{ id: "conv_1", unreadCount: 3 }]]);

    await syncWhatsappWebUnreadCount(input);

    expect(updateValues[0]).toMatchObject({ unreadCount: 0 });
    expect(updateWhere).toHaveBeenCalledOnce();
    expect(publish).toHaveBeenCalledWith("org_1", {
      type: "conversation.updated",
      data: { conversation: { id: "conv_1" } },
    });
    const where = dialect.sqlToQuery(whereClauses[0]!);
    expect(where.params).toEqual(expect.arrayContaining([
      "org_1", "linea_1", "whatsapp", false, "org_1", "whatsapp", false,
      "27947973005491@lid",
    ]));
  });

  it("usa el teléfono como respaldo si WhatsApp migró de @c.us a @lid", async () => {
    setupDb([[], [{ id: "conv_legacy", unreadCount: 1 }]]);

    await syncWhatsappWebUnreadCount(input);

    expect(whereClauses).toHaveLength(2);
    expect(dialect.sqlToQuery(whereClauses[1]!).params)
      .toContain("573152485340");
    expect(updateValues[0]).toMatchObject({ unreadCount: 0 });
    expect(publish).toHaveBeenCalledOnce();
  });

  it("no modifica coincidencias ambiguas ni publica falsos cambios", async () => {
    setupDb([[], [
      { id: "conv_a", unreadCount: 1 },
      { id: "conv_b", unreadCount: 1 },
    ]]);

    await syncWhatsappWebUnreadCount(input);

    expect(updateValues).toHaveLength(0);
    expect(publish).not.toHaveBeenCalled();
  });

  it("no emite eventos repetidos si el contador ya coincide", async () => {
    setupDb([[{ id: "conv_1", unreadCount: 0 }]]);

    await syncWhatsappWebUnreadCount(input);

    expect(updateValues).toHaveLength(0);
    expect(publish).not.toHaveBeenCalled();
  });
});
