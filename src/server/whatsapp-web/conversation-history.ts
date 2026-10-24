import { isWhatsappSystemNotice, type WhatsappHistoryState } from "@/lib/whatsapp-history";

export type HistorySnapshot = { transferComplete: boolean | null; transferType: number | null };

function transferSettled(snapshot: HistorySnapshot) {
  // «Terminó este bloque» no equivale a «no queda historial en el teléfono».
  return snapshot.transferComplete === true && [1, 3].includes(snapshot.transferType ?? -1);
}

/** Se ejecuta en la página vinculada, únicamente sobre el chat de su propia línea. */
export function readWhatsappHistorySnapshot(chatId: string): HistorySnapshot {
  const scope = globalThis as unknown as { require(name: string): unknown };
  const { createWid } = scope.require("WAWebWidFactory") as { createWid(id: string): unknown };
  const { Chat } = scope.require("WAWebCollections") as { Chat: { get(wid: unknown): {
    endOfHistoryTransfer?: boolean; endOfHistoryTransferType?: number;
  } | undefined } };
  const chat = Chat.get(createWid(chatId));
  return {
    transferComplete: typeof chat?.endOfHistoryTransfer === "boolean" ? chat.endOfHistoryTransfer : null,
    transferType: typeof chat?.endOfHistoryTransferType === "number" ? chat.endOfHistoryTransferType : null,
  };
}

type HistoryMessage = { type: string; isNotification?: boolean; isStatus?: boolean; timestamp?: number };

/** La petición al teléfono es asíncrona: se conservan las muestras y se relee. */
export async function recoverConversationHistory<T extends HistoryMessage>(input: {
  load: (cachedOnly: boolean) => Promise<T[]>; request: () => Promise<boolean>; inspect: () => Promise<HistorySnapshot>;
  key: (message: T) => string; limit: number;
  onProgress?: (count: number) => void;
  sleep?: (milliseconds: number) => Promise<void>; now?: () => number;
  waitMs?: number;
}) {
  const now = input.now ?? Date.now;
  const sleep = input.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  const messages = new Map<string, T>();
  let snapshot: HistorySnapshot = { transferComplete: null, transferType: null };
  let timedOut = false;
  async function sample(cachedOnly = false) {
    const fetched = await input.load(cachedOnly);
    for (const message of fetched) if (!message.isStatus && !isWhatsappSystemNotice(message)) messages.set(input.key(message), message);
    snapshot = await input.inspect().catch(() => ({ transferComplete: null, transferType: null }));
    input.onProgress?.(Math.min(input.limit, messages.size));
  }
  await sample(true);
  // El adaptador público aplica las condiciones de disponibilidad de WhatsApp.
  const requested = await input.request().catch(() => false);
  const deadline = now() + (requested ? input.waitMs ?? 20_000 : 2_000);
  try { await sample(); } catch { timedOut = true; }
  if (!timedOut && now() < deadline && messages.size < input.limit
    && !transferSettled(snapshot) && (requested || snapshot.transferComplete === false)) {
    do {
      await sleep(Math.min(1_000, Math.max(0, deadline - now())));
      try { await sample(); } catch { timedOut = true; break; }
      if (transferSettled(snapshot) || messages.size >= input.limit) break;
    } while (now() < deadline);
  }
  const historyState: WhatsappHistoryState = messages.size >= input.limit ? "limited"
    : transferSettled(snapshot) ? "complete"
    : requested || timedOut ? "pending"
    : snapshot.transferComplete === false || snapshot.transferType !== null ? "partial" : "unknown";
  return { messages: [...messages.values()].sort((left, right) => (left.timestamp ?? 0) - (right.timestamp ?? 0)).slice(-input.limit),
    historyState, historyRequested: requested };
}
