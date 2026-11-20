import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn<typeof fetch>(),
  credential: { organizationId: "org", email: "admin@example.com", passwordCipher: "cipher", passwordIv: "iv", passwordTag: "tag", enabled: true },
}));

vi.mock("@/lib/crypto", () => ({ decryptSecret: () => "admin-password", encryptSecret: () => ({}) }));
vi.mock("@/lib/db", async (original) => {
  const db = await original<typeof import("@/lib/db")>();
  return { ...db, getDb: () => ({
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [mocks.credential] }) }) }),
  }) };
});

import { requestNetflixCode } from "@/server/streaming-box-codes/automation";

beforeEach(() => {
  mocks.fetch.mockReset();
  mocks.fetch.mockImplementation(async (input) => {
    const url = String(input);
    const body = url.endsWith("/auth/login")
      ? { ok: true, user: { role: "admin" } }
      : url.endsWith("/codes/netflix/request")
        ? { ok: true, code: "123456" }
        : { ok: true };
    const headers = new Headers({ "content-type": "application/json" });
    if (url.endsWith("/auth/login")) headers.set("set-cookie", "session=admin; Path=/");
    return new Response(JSON.stringify(body), { status: 200, headers });
  });
  vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => vi.unstubAllGlobals());

describe("código temporal automatizado", () => {
  it("consulta a Streaming Box con la acción Netflix Temporal", async () => {
    await expect(requestNetflixCode("org", 8255)).resolves.toBe("123456");
    const providerCall = mocks.fetch.mock.calls.find(([url]) => String(url).endsWith("/codes/netflix/request"));
    expect(JSON.parse(String(providerCall?.[1]?.body))).toEqual({ orderNumber: "8255", action: "temporary" });
  });
});
