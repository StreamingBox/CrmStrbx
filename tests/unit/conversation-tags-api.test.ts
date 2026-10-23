import { beforeEach, describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";

const state = vi.hoisted(() => ({
  selectRows: [] as unknown[][],
  whereConditions: [] as unknown[],
  inserted: [] as unknown[],
  assignmentDeletes: 0,
  updatedConversationTags: [] as {
    id: string;
    name: string;
    color: "blue" | "green" | "amber" | "red" | "violet" | "gray";
  }[],
  contactUpdates: [] as unknown[],
  transactionCalled: false,
}));

vi.mock("@/lib/auth/session", () => ({
  UnauthorizedError: class UnauthorizedError extends Error {},
  requireSession: async () => ({
    userId: "usr_a",
    organizationId: "org_a",
    role: "owner",
  }),
  getSessionOrNull: async () => ({
    userId: "usr_a",
    organizationId: "org_a",
    role: "owner",
  }),
}));

vi.mock("@/lib/db", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/db")>();
  class FakeQuery {
    from() {
      return this;
    }
    innerJoin() {
      return this;
    }
    leftJoin() {
      return this;
    }
    orderBy() {
      return this;
    }
    for() {
      return this;
    }
    where(condition: unknown) {
      state.whereConditions.push(condition);
      return this;
    }
    limit() {
      return this;
    }
    then<TResult1 = unknown[], TResult2 = never>(
      onfulfilled?:
        | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
        | null,
      onrejected?:
        | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
        | null
    ) {
      return Promise.resolve(state.selectRows.shift() ?? []).then(
        onfulfilled,
        onrejected
      );
    }
  }
  const database = {
    select: () => new FakeQuery(),
    insert: () => ({
      ignore() {
        return this;
      },
      values: async (value: unknown) => {
        state.inserted.push(value);
      },
    }),
    delete: () => ({
      where: async () => {
        state.assignmentDeletes += 1;
      },
    }),
    update: () => ({
      set: (value: unknown) => {
        state.contactUpdates.push(value);
        return { where: async () => undefined };
      },
    }),
    transaction: async (run: (tx: unknown) => Promise<void>) => {
      state.transactionCalled = true;
      await run(database);
    },
  };
  return { ...original, getDb: () => database };
});

vi.mock("@/server/inbox/queries", () => ({
  getConversation: async () => ({
    conversation: {},
    contact: {},
    anuncio: null,
    whatsappAccount: null,
    tags: state.updatedConversationTags,
  }),
  serializeConversation: (...args: unknown[]) => ({ tags: args[6] }),
}));
vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));

const { GET, POST } = await import("@/app/api/conversation-tags/route");
const { PUT } = await import("@/app/api/conversations/[id]/tags/route");

beforeEach(() => {
  state.selectRows = [];
  state.whereConditions = [];
  state.inserted = [];
  state.assignmentDeletes = 0;
  state.updatedConversationTags = [];
  state.contactUpdates = [];
  state.transactionCalled = false;
});

describe("API de etiquetas de conversaciones", () => {
  it("lista solo etiquetas de la organización autenticada", async () => {
    state.selectRows.push([
      { id: "tag_1", name: "VIP", color: "blue" },
    ]);
    const response = await GET();
    const query = new MySqlDialect().sqlToQuery(state.whereConditions[0] as never);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      tags: [{ id: "tag_1", name: "VIP", color: "blue" }],
    });
    expect(query.sql).toContain("organization_id");
    expect(query.params).toContain("org_a");
  });

  it("normaliza nombre y espacios antes de persistir", async () => {
    state.selectRows.push([]);
    const response = await POST(
      new Request("http://localhost/api/conversation-tags", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "  PAGO   Pendiente ", color: "amber" }),
      })
    );

    expect(response.status).toBe(201);
    expect(state.inserted[0]).toMatchObject({
      organizationId: "org_a",
      name: "PAGO Pendiente",
      nameKey: "pago pendiente",
      color: "amber",
    });
  });

  it("no crea un nombre duplicado dentro de la misma organización", async () => {
    state.selectRows.push([{ id: "tag_existente" }]);
    const response = await POST(
      new Request("http://localhost/api/conversation-tags", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "vip", color: "blue" }),
      })
    );

    expect(response.status).toBe(409);
    expect(state.inserted).toHaveLength(0);
  });

  it("rechaza etiquetas ajenas sin tocar las asignaciones del chat", async () => {
    state.selectRows.push([{ id: "cv_1" }], []);
    const response = await PUT(
      new Request("http://localhost/api/conversations/cv_1/tags", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tagIds: ["tag_de_otro_tenant"] }),
      }),
      { params: Promise.resolve({ id: "cv_1" }) }
    );

    expect(response.status).toBe(422);
    expect(state.transactionCalled).toBe(false);
    const query = new MySqlDialect().sqlToQuery(state.whereConditions[1] as never);
    expect(query.params).toContain("org_a");
    expect(query.params).toContain("tag_de_otro_tenant");
  });

  it("quita IDs repetidos y guarda una sola asignación", async () => {
    state.selectRows.push([{ id: "cv_1" }], [{ id: "tag_1" }]);
    state.updatedConversationTags = [
      { id: "tag_1", name: "VIP", color: "blue" },
    ];
    const response = await PUT(
      new Request("http://localhost/api/conversations/cv_1/tags", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tagIds: ["tag_1", "tag_1"] }),
      }),
      { params: Promise.resolve({ id: "cv_1" }) }
    );

    expect(response.status).toBe(200);
    expect(state.transactionCalled).toBe(true);
    expect(state.assignmentDeletes).toBe(1);
    expect(state.inserted).toHaveLength(1);
    expect(state.inserted[0]).toHaveLength(1);
    await expect(response.json()).resolves.toEqual({
      tags: [{ id: "tag_1", name: "VIP", color: "blue" }],
    });
  });

  it("asigna o difiere el consecutivo de revendedor según la sincronización de Google", async () => {
    state.selectRows.push(
      [{ id: "cv_1", contactId: "ct_1", isGroup: false }],
      [{ id: "tag_rev", name: "Revendedor", color: "blue" }],
      [{ id: "org_a" }],
      [{ id: "assignment_1" }],
      [{ clientNumber: 153, isReseller: false, resellerNumber: null }],
      []
    );
    state.updatedConversationTags = [
      { id: "tag_rev", name: "Revendedor", color: "blue" },
    ];
    const response = await PUT(
      new Request("http://localhost/api/conversations/cv_1/tags", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tagIds: ["tag_rev"] }),
      }),
      { params: Promise.resolve({ id: "cv_1" }) }
    );

    expect(response.status).toBe(200);
    expect(state.contactUpdates).toContainEqual({
      isReseller: true,
      resellerNumber: process.env.GOOGLE_CONTACTS_SYNC === "on" ? null : 1,
      clientNumber: null,
      updatedAt: expect.any(Date),
    });
    expect(state.inserted).toContainEqual({
      id: expect.stringMatching(/^cnum_/),
      organizationId: "org_a",
      clientNumber: 153,
    });
  });

  it("al quitar la etiqueta recupera o difiere el número de cliente", async () => {
    state.selectRows.push(
      [{ id: "cv_1", contactId: "ct_1", isGroup: false }],
      [{ id: "org_a" }],
      [],
      [{ clientNumber: null, isReseller: true, resellerNumber: 1 }],
      [{ id: "recycled_1", number: 68 }]
    );
    state.updatedConversationTags = [];
    const response = await PUT(
      new Request("http://localhost/api/conversations/cv_1/tags", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tagIds: [] }),
      }),
      { params: Promise.resolve({ id: "cv_1" }) }
    );

    expect(response.status).toBe(200);
    expect(state.contactUpdates).toContainEqual({
      isReseller: false,
      clientNumber: process.env.GOOGLE_CONTACTS_SYNC === "on" ? null : 68,
      updatedAt: expect.any(Date),
    });
  });
});
