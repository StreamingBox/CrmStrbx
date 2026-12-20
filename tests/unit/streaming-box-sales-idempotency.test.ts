import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getStreamingBoxIdempotencyKey,
  markStreamingBoxOperationComplete,
  markStreamingBoxOperationFailed,
} from "@/lib/streaming-box-sales/idempotency";

function installSessionStorage() {
  const values = new Map<string, string>();
  const storage: Storage = {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, String(value)); },
  };
  vi.stubGlobal("sessionStorage", storage);
  return storage;
}

describe("claves idempotentes de ventas", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("conserva la clave pendiente incluso si cambia el orden de las propiedades", () => {
    installSessionStorage();
    const first = getStreamingBoxIdempotencyKey("chat:cv_1", { userId: 7, items: [{ accountId: 4, platformPriceId: 2 }] });
    const retry = getStreamingBoxIdempotencyKey("chat:cv_1", { items: [{ platformPriceId: 2, accountId: 4 }], userId: 7 });
    expect(retry).toBe(first);
  });

  it("solo emite una clave nueva después de una respuesta terminal", () => {
    installSessionStorage();
    const scope = "chat:cv_2";
    const request = { type: "renewal", subscriptionId: 81 };
    const first = getStreamingBoxIdempotencyKey(scope, request);
    markStreamingBoxOperationFailed(scope, request, first);
    const retryAfterConfirmedFailure = getStreamingBoxIdempotencyKey(scope, request);
    expect(retryAfterConfirmedFailure).not.toBe(first);

    markStreamingBoxOperationComplete(scope, request, retryAfterConfirmedFailure);
    const nextIntent = getStreamingBoxIdempotencyKey(scope, request);
    expect(nextIntent).not.toBe(retryAfterConfirmedFailure);
  });

  it("no libera una clave si el cierre corresponde a una operación distinta", () => {
    installSessionStorage();
    const scope = "chat:cv_3";
    const request = { userId: 7, items: [{ accountId: 8, platformPriceId: 9 }] };
    const first = getStreamingBoxIdempotencyKey(scope, request);
    markStreamingBoxOperationFailed(scope, request, "otra-clave".padEnd(16, "x"));
    expect(getStreamingBoxIdempotencyKey(scope, request)).toBe(first);
  });
});
