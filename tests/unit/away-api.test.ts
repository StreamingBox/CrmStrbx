import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: { userId: "u_owner", organizationId: "org_owner", role: "owner" }, get: vi.fn(), set: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), withAuth: (handler: (...args: unknown[]) => unknown) => (...args: unknown[]) => handler(mocks.session, ...args) }));
vi.mock("@/server/away/settings", () => ({ getAwaySettings: mocks.get, setAwaySettings: mocks.set }));
import { GET, PUT } from "@/app/api/settings/availability/route";
describe("API de disponibilidad", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.session.role = "owner"; mocks.get.mockResolvedValue({ enabled: false }); mocks.set.mockResolvedValue({ enabled: true }); });
  const request = (body: unknown) => new Request("https://crm.test/api/settings/availability", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  it("lee solo la organización de la sesión", async () => {
    expect(await (await GET()).json()).toMatchObject({ enabled: false, message: expect.stringContaining("no estamos disponibles") });
    expect(mocks.get).toHaveBeenCalledWith("org_owner");
  });
  it.each(["owner", "admin"])("%s puede cambiar la disponibilidad de su organización", async (role) => {
    mocks.session.role = role;
    expect((await PUT(request({ enabled: true }))).status).toBe(200);
    expect(mocks.set).toHaveBeenCalledExactlyOnceWith("org_owner", true);
  });
  it("miembros no pueden activar ni desactivar", async () => {
    mocks.session.role = "member";
    expect((await PUT(request({ enabled: true }))).status).toBe(403);
    expect((await PUT(request({ enabled: false }))).status).toBe(403);
    expect(mocks.set).not.toHaveBeenCalled();
  });
  it.each([{ enabled: "true" }, { enabled: true, organizationId: "org_other" }, {}])("rechaza cuerpos inválidos o selección de otra organización %j", async (body) => {
    expect((await PUT(request(body))).status).toBe(422); expect(mocks.set).not.toHaveBeenCalled();
  });
});
