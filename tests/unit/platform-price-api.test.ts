import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: { organizationId: "org_owner", role: "owner" }, list: vi.fn(), save: vi.fn(), importPrices: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), withAuth: (handler: (...args: unknown[]) => unknown) => (...args: unknown[]) => handler(mocks.session, ...args) }));
vi.mock("@/server/platform-prices/service", async (original) => ({ ...await original<typeof import("@/server/platform-prices/service")>(), listPlatformPrices: mocks.list, savePlatformPrice: mocks.save, importApprovedPlatformPrices: mocks.importPrices }));
import { GET, POST, PUT } from "@/app/api/settings/platform-prices/route";
const platform = { name: "Netflix", shortcut: "netflix", aliases: ["netflix"], priceCop: 15000, durationDays: 30, enabled: true, stockAvailable: true };
const request = (body: unknown) => new Request("https://crm.test/api/settings/platform-prices", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
describe("API de tarifas", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.session.role = "owner"; mocks.list.mockResolvedValue([]); mocks.save.mockResolvedValue(platform); mocks.importPrices.mockResolvedValue(6); });
  it("usa únicamente la organización autenticada", async () => {
    expect((await GET()).status).toBe(200);
    expect(mocks.list).toHaveBeenCalledWith("org_owner");
    expect((await PUT(request(platform))).status).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith("org_owner", platform);
  });
  it("miembros pueden consultar pero no editar ni importar", async () => {
    mocks.session.role = "member";
    expect((await GET()).status).toBe(200);
    expect((await PUT(request(platform))).status).toBe(403);
    expect((await POST()).status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.importPrices).not.toHaveBeenCalled();
  });
  it.each([{ priceCop: -1 }, { priceCop: 12.5 }, { durationDays: 0 }, { priceCop: "15000" }, { shortcut: "pago" }, { organizationId: "org_other" }])("rechaza cambios inválidos %j", async (change) => {
    expect((await PUT(request({ ...platform, ...change }))).status).toBe(422);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
