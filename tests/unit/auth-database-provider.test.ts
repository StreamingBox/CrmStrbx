import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  drizzleAdapter: vi.fn(() => ({ kind: "database-adapter" })),
}));

vi.mock("better-auth", () => ({ betterAuth: vi.fn((options) => ({ options })) }));
vi.mock("better-auth/adapters/drizzle", () => ({
  drizzleAdapter: mocks.drizzleAdapter,
}));
vi.mock("better-auth/api", () => ({
  APIError: class extends Error {},
  createAuthMiddleware: (handler: unknown) => handler,
}));
vi.mock("better-auth/plugins", () => ({ organization: () => ({}) }));
vi.mock("@/lib/db", () => ({
  getDb: () => ({ database: "mysql" }),
  schema: {
    user: {},
    session: {},
    account: {},
    verification: {},
    organization: {},
    member: {},
    invitation: {},
  },
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ APP_BASE_URL: "https://crm.example", BETTER_AUTH_SECRET: "x".repeat(32) }),
}));
vi.mock("@/lib/rate-limit", () => ({
  AUTH_RATE_LIMIT: {},
  checkRateLimit: vi.fn(),
  clientIp: vi.fn(),
}));
vi.mock("@/server/auth/on-signup", () => ({
  onUserCreated: vi.fn(),
  resolveActiveOrganizationId: vi.fn(),
}));
vi.mock("@/server/auth/registration", () => ({
  isPublicSignupAllowed: vi.fn(),
}));

describe("adaptador de autenticación", () => {
  beforeEach(() => mocks.drizzleAdapter.mockClear());

  it("configura Better Auth para el dialecto MySQL/MariaDB de Drizzle", async () => {
    const { getAuth } = await import("@/lib/auth");
    getAuth();

    expect(mocks.drizzleAdapter).toHaveBeenCalledWith(
      { database: "mysql" },
      expect.objectContaining({ provider: "mysql" })
    );
  });
});
