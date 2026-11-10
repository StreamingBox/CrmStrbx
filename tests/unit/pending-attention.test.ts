import { beforeEach, describe, expect, it, vi } from "vitest";
import { isClosingAcknowledgement, pendingWaitLabel } from "@/lib/pending-attention";
import { pendingAttention } from "@/server/inbox/pending-attention";
const state = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/db", async (original) => ({ ...await original<typeof import("@/lib/db")>(), getSql: () => ({ query: state.query }) }));
beforeEach(() => state.query.mockReset());
describe("cola de atención pendiente", () => {
  it("oculta cierres pero conserva una confirmación comercial sin responder", () => {
    expect(isClosingAcknowledgement("Muchas gracias 🤗")).toBe(true);
    expect(isClosingAcknowledgement("Ok listo gracias")).toBe(true);
    expect(isClosingAcknowledgement("Ya pude, muchas gracias veci 🤗")).toBe(true);
    expect(isClosingAcknowledgement("Listo")).toBe(false);
    expect(isClosingAcknowledgement("Gracias, me envías Nequi?")).toBe(false);
    expect(isClosingAcknowledgement(null)).toBe(false);
  });
  it("calcula la espera sin números negativos", () => {
    const now = Date.parse("2026-11-06T23:00:00Z");
    expect(pendingWaitLabel("2026-11-06T12:30:00Z", now)).toBe("10 h 30 min");
    expect(pendingWaitLabel("2026-11-06T23:10:00Z", now)).toBe("Ahora");
  });
  it("pagina veinte, prioriza códigos y soportes y excluye agradecimientos", async () => {
    const base = { name: "Contacto", line: "WhatsApp 2", at: new Date("2026-11-06T10:00:00Z"), text: "Quiero Netflix", handoff_reason: null, after_away: 0 };
    state.query.mockResolvedValue([[...Array.from({ length: 23 }, (_, index) => ({ ...base, id: `v${String(index).padStart(2,"0")}` })),
      { ...base, id: "soporte", text: "No puedo entrar a Netflix", handoff_reason: "soporte" },
      { ...base, id: "codigo", text: "Me pide código", after_away: 1 },
      { ...base, id: "gracias", text: "Muchas gracias" }]]);
    const first = await pendingAttention("org_one", 1);
    expect(first).toMatchObject({ total: 25, page: 1, pages: 2 });
    expect(first.items).toHaveLength(20);
    expect(first.items[0]).toMatchObject({ conversationId: "codigo", reason: "codigo", afterAway: true });
    expect(first.items[1]).toMatchObject({ conversationId: "soporte", reason: "soporte" });
    const last = await pendingAttention("org_one", 99);
    expect(last.page).toBe(2); expect(last.items).toHaveLength(5);
    const [query, params] = state.query.mock.calls[0]!;
    expect(params[0]).toBe("org_one");
    expect(query).toContain("ct.organization_id=c.organization_id");
    for (const exclusion of ["ct.is_group=0", "ct.is_system=0", "ct.is_reseller=0", "ct.exclude_from_google_sync=0"]) expect(query).toContain(exclusion);
    expect(query).toContain("mo.status<>'failed'");
    expect(query).toContain("COALESCE(mo.text,'')");
  });
});
