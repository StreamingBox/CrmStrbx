import type { ConversationDto } from "@/lib/types";

/** Una petición en vuelo y una reconciliación posterior si llegan más eventos. */
export function createCoalescedRefresh(work: (full: boolean) => Promise<void>) {
  let running: Promise<void> | null = null;
  let pending = false;
  let needsFull = false;
  return (full = false): Promise<void> => {
    pending = true;
    needsFull ||= full;
    if (running) return running;
    running = Promise.resolve().then(async () => {
      while (pending) {
        pending = false;
        const complete = needsFull;
        needsFull = false;
        await work(complete);
      }
    }).finally(() => { running = null; });
    return running;
  };
}

export function mergeConversationUpdates(
  current: ConversationDto[] | null,
  updates: ConversationDto[]
): ConversationDto[] {
  const byId = new Map(current?.map((conversation) => [conversation.id, conversation]));
  for (const conversation of updates) byId.set(conversation.id, conversation);
  return [...byId.values()].sort((left, right) =>
    (Date.parse(right.lastMessageAt ?? "") || 0) - (Date.parse(left.lastMessageAt ?? "") || 0)
  );
}
