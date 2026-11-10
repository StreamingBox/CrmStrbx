import { beforeEach, describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { getUnreadCount } from "@/server/inbox/unread";

const state = vi.hoisted(() => ({ rows: [] as { total: number | string | null }[], where: undefined as SQL | undefined }));
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  return { ...actual, getDb: () => ({ select: () => ({ from: () => ({
    where: (where: SQL) => { state.where = where; return Promise.resolve(state.rows); },
  }) }) }) };
});

beforeEach(() => { state.rows = []; state.where = undefined; });
describe("contador liviano del menú", () => {
  it("devuelve un número para SUM de MySQL y cero sin conversaciones", async () => {
    state.rows = [{ total: "15" }];
    expect(await getUnreadCount("org_a")).toBe(15);
    state.rows = [{ total: null }];
    expect(await getUnreadCount("org_a")).toBe(0);
  });
  it("filtra la organización y excluye las conversaciones del Laboratorio", async () => {
    await getUnreadCount("org_privada");
    const query = new MySqlDialect().sqlToQuery(state.where!);
    expect(query.sql).toContain("organization_id");
    expect(query.sql).toContain("is_test");
    expect(query.sql).toContain("is_system=1");
    expect(query.params).toEqual(["org_privada", false, "org_privada"]);
  });
});
