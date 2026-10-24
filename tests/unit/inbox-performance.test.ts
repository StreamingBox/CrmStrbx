import { describe, expect, it, vi } from "vitest";
import { createCoalescedRefresh, mergeConversationUpdates } from "@/lib/inbox-refresh";
import { MediaDownloadQueue } from "@/server/whatsapp/media-queue";
import type { ConversationDto } from "@/lib/types";

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

describe("refresco bajo ráfagas de SSE", () => {
  it("no solapa consultas y recoge una reconciliación completa pedida en vuelo", async () => {
    const gate = deferred();
    const work = vi.fn().mockImplementationOnce(() => gate.promise).mockResolvedValue(undefined);
    const refresh = createCoalescedRefresh(work);
    const first = refresh();
    await Promise.resolve();
    for (let i = 0; i < 100; i++) expect(refresh(i === 50)).toBe(first);
    expect(work).toHaveBeenCalledTimes(1);
    gate.resolve();
    await first;
    expect(work.mock.calls).toEqual([[false], [true]]);
    await refresh();
    expect(work).toHaveBeenCalledTimes(3);
  });

  it("conserva los chats no modificados y ordena el nuevo mensaje al principio", () => {
    const conversation = (id: string, date: string) => ({ id, lastMessageAt: date } as ConversationDto);
    const a = conversation("a", "2026-10-24T10:00:00Z");
    const b = conversation("b", "2026-10-24T09:00:00Z");
    const changed = conversation("b", "2026-10-24T11:00:00Z");
    expect(mergeConversationUpdates([a, b], [changed])).toEqual([changed, a]);
  });
});

describe("descargas de historial limitadas", () => {
  it("limita concurrencia, deduplica y da prioridad a un archivo abierto por la persona", async () => {
    const queue = new MediaDownloadQueue(1);
    const gate = deferred<string>();
    const order: string[] = [];
    const first = queue.enqueue("org:live", () => gate.promise);
    const background = queue.enqueue("org:history", async () => { order.push("history"); return "old"; }, true);
    const urgent = queue.enqueue("org:opened", async () => { order.push("opened"); return "new"; });
    expect(queue.enqueue("org:live", async () => "duplicate")).toBe(first);
    await Promise.resolve();
    expect(order).toEqual([]);
    gate.resolve("first");
    await Promise.all([first, background, urgent]);
    expect(order).toEqual(["opened", "history"]);
  });

  it("un fallo libera el turno y no mezcla claves de organizaciones distintas", async () => {
    const queue = new MediaDownloadQueue(1);
    const fail = queue.enqueue("one:asset", async () => { throw new Error("expired"); });
    const next = queue.enqueue("two:asset", async () => "available");
    await expect(fail).rejects.toThrow("expired");
    await expect(next).resolves.toBe("available");
  });
});
