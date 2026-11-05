import { beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
const state = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, updates: [] as Array<{ table: unknown; patch: Record<string, unknown> }> }));
vi.mock("@/lib/db", async (original) => {
  const real = await original<typeof import("@/lib/db")>();
  const db = {
    select: () => {
      const query = { from: () => query, where: () => query, for: () => query,
        limit: async () => state.row ? [{ ...state.row }] : [],
        getSQL: () => sql`select id from conversation where 1 = 0` };
      return query;
    },
    insert: () => ({ ignore: () => ({ values: async ({ organizationId }: { organizationId: string }) => {
      state.row ??= { organizationId, enabled: false, activationId: null, activatedAt: null, resumedAt: null, updatedAt: new Date() };
    } }) }),
    update: (table: unknown) => ({ set: (patch: Record<string, unknown>) => ({ where: async () => {
      state.updates.push({ table, patch });
      if (table === real.schema.awaySetting) state.row = { ...state.row, ...patch };
      return [{ affectedRows: 1 }];
    } }) }),
    transaction: async <T>(callback: (tx: Record<string, unknown>) => Promise<T>): Promise<T> => callback(db),
  };
  return { ...real, getDb: () => db };
});
import { getAwaySettings, setAwaySettings } from "@/server/away/settings";
import { schema } from "@/lib/db";
describe("persistencia de disponibilidad", () => {
  beforeEach(() => { state.row = null; state.updates = []; });
  it("sin configuración inicia desactivado y no escribe al consultar", async () => {
    expect(await getAwaySettings("org_one")).toEqual({ enabled: false, activationId: null, activatedAt: null, resumedAt: null });
    expect(state.row).toBeNull();
  });
  it("activar dos veces no cambia la activación ni reinicia deduplicación", async () => {
    const first = await setAwaySettings("org_one", true); const writes = state.updates.length;
    const second = await setAwaySettings("org_one", true);
    expect(second.activationId).toBe(first.activationId); expect(first.activationId).toMatch(/^away_/);
    expect(state.updates.length).toBe(writes);
    expect((await getAwaySettings("org_one")).enabled).toBe(true);
  });
  it("regresar cancela avisos/turnos pendientes sin tocar pausas individuales", async () => {
    await setAwaySettings("org_one", true); state.updates = [];
    const returned = await setAwaySettings("org_one", false);
    expect(returned.enabled).toBe(false); expect(returned.resumedAt).toBeInstanceOf(Date);
    expect(state.updates.some(({ table, patch }) => table === schema.awayReply && patch.status === "skipped")).toBe(true);
    expect(state.updates.some(({ table, patch }) => table === schema.dispatch && patch.status === "descartado")).toBe(true);
    expect(state.updates.some(({ table }) => [schema.contact, schema.conversation, schema.agentProfile].includes(table as typeof schema.contact))).toBe(false);
  });
  it("otra activación crea un periodo distinto", async () => {
    const first = await setAwaySettings("org_one", true);
    await setAwaySettings("org_one", false);
    const second = await setAwaySettings("org_one", true);
    expect(second.activationId).not.toBe(first.activationId);
  });
  it("guardar desactivado repetidamente no altera el corte de regreso", async () => {
    await setAwaySettings("org_one", true); const returned = await setAwaySettings("org_one", false);
    const writes = state.updates.length;
    expect((await setAwaySettings("org_one", false)).resumedAt).toEqual(returned.resumedAt);
    expect(state.updates.length).toBe(writes);
  });
});
