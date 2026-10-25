import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireSession, UnauthorizedError } from "@/lib/auth/session";

const state = vi.hoisted(() => ({
  userId: "user_a" as string | null,
  membership: { organizationId: "org_a", role: "owner" } as { organizationId: string; role: string } | null,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/auth", () => ({ getAuth: () => ({ api: {
  getSession: async () => state.userId ? { user: { id: state.userId } } : null,
} }) }));
vi.mock("@/server/auth/on-signup", () => ({ resolveMembership: async () => state.membership }));

beforeEach(() => {
  state.userId = "user_a";
  state.membership = { organizationId: "org_a", role: "owner" };
});

describe("la deduplicación del render no conserva autorización entre peticiones API", () => {
  it("un segundo usuario recibe su propia organización y rol", async () => {
    expect(await requireSession()).toEqual({ userId: "user_a", organizationId: "org_a", role: "owner" });
    state.userId = "user_b";
    state.membership = { organizationId: "org_b", role: "member" };
    expect(await requireSession()).toEqual({ userId: "user_b", organizationId: "org_b", role: "member" });
  });
  it("no reutiliza una sesión cerrada ni una membresía retirada", async () => {
    await requireSession();
    state.userId = null;
    await expect(requireSession()).rejects.toBeInstanceOf(UnauthorizedError);
    state.userId = "user_a";
    state.membership = null;
    await expect(requireSession()).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
