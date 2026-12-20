import { beforeEach, describe, expect, it, vi } from "vitest";
import { restoreWhatsappAfterRestart, resumeWhatsappOnBoot } from "@/server/whatsapp-web/boot";

const state = vi.hoisted(() => ({ webEnabled: true, organizations: [{ organizationId: "org_a" }, { organizationId: "org_b" }],
  query: vi.fn(), resume: vi.fn() }));
vi.mock("@/server/whatsapp-web/auto-resume", () => ({ resumeWhatsappForNavigation: state.resume }));
vi.mock("@/server/whatsapp-web/client", () => ({ whatsappWebEnabled: () => state.webEnabled }));
vi.mock("@/lib/db", async (original) => {
  const actual = await original<typeof import("@/lib/db")>();
  return { ...actual, getDb: () => ({ selectDistinct: () => ({ from: () => ({ where: state.query }) }) }) };
});
beforeEach(() => {
  state.webEnabled = true;
  state.organizations = [{ organizationId: "org_a" }, { organizationId: "org_b" }];
  state.query.mockReset().mockImplementation(async () => state.organizations);
  state.resume.mockReset().mockResolvedValue(undefined);
});

describe("reanudación de WhatsApp sin navegador abierto", () => {
  it("reanuda por organización al arrancar sin requerir sesión de usuario", async () => {
    await restoreWhatsappAfterRestart();
    expect(state.resume.mock.calls).toEqual([["org_a"], ["org_b"]]);
    expect(state.query).toHaveBeenCalledOnce();
  });
  it("un fallo en una organización no bloquea la otra", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      state.resume.mockRejectedValueOnce(new Error("fallo ficticio"));
      await expect(restoreWhatsappAfterRestart()).resolves.toBeUndefined();
      expect(state.resume).toHaveBeenCalledTimes(2);
      expect(error).toHaveBeenCalledOnce();
    } finally { error.mockRestore(); }
  });
  it("no consulta ni conecta sesiones cuando Chromium está apagado", async () => {
    state.webEnabled = false;
    resumeWhatsappOnBoot();
    await restoreWhatsappAfterRestart();
    expect(state.query).not.toHaveBeenCalled();
    expect(state.resume).not.toHaveBeenCalled();
  });
  it("sin cuentas con conexión automática no inicia sesiones", async () => {
    state.organizations = [];
    await restoreWhatsappAfterRestart();
    expect(state.resume).not.toHaveBeenCalled();
  });
});
