import { afterEach, describe, expect, it, vi } from "vitest";
import { withStreamingBoxCodeLock } from "@/lib/streaming-box-codes/api";
afterEach(() => vi.unstubAllGlobals());
describe("consulta y entrega de códigos", () => {
  it("mantiene una sola operación por cuenta hasta terminar la entrega", async () => {
    vi.stubGlobal("navigator", {});
    let finish!: () => void;
    const work = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const first = withStreamingBoxCodeLock("netflix", "123", work);
    await expect(withStreamingBoxCodeLock("netflix", "123", work)).rejects.toThrow("en curso");
    expect(work).toHaveBeenCalledTimes(1);
    finish(); await first;
    await expect(withStreamingBoxCodeLock("netflix", "123", async () => "ok")).resolves.toBe("ok");
  });
  it("una consulta de otra pestaña impide solicitar otro código", async () => {
    const work = vi.fn();
    vi.stubGlobal("navigator", { locks: { request: async (_key: string, _options: unknown, callback: (lock: null) => Promise<unknown>) => callback(null) } });
    await expect(withStreamingBoxCodeLock("netflix", "123", work)).rejects.toThrow("otra pestaña");
    expect(work).not.toHaveBeenCalled();
  });
});
