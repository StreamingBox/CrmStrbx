import type { ModelHandoffDetail } from "@/lib/automation-status";

export type EventHandlers = {
  onMessageNew?: (data: {
    conversationId: string;
    message: unknown;
    isGroup?: boolean;
  }) => void;
  onMessageStatus?: (data: {
    conversationId: string;
    messageId: string;
    status: string;
    /** Motivo, presente solo cuando status = "failed". */
    error?: string | null;
  }) => void;
  onMessageUpdated?: (data: { conversationId: string; message: unknown }) => void;
  onConversationUpdated?: (data: {
    conversation: unknown;
    attentionRequired?: { reason: ModelHandoffDetail };
  }) => void;
  onConversationCleared?: (data: { conversationId: string }) => void;
  onContactAvatarUpdated?: (data: {
    contactId: string;
    profilePhotoUrl: string;
  }) => void;
  /** 026 */
  onConversationDeleted?: (data: {
    conversationId: string;
    contactId: string;
    contactDeleted: boolean;
  }) => void;
  onLabRun?: (data: {
    runId: string;
    status: string;
    progress: { done: number; total: number };
    score?: number | null;
  }) => void;
  /** 015 — Algo cambió en la agenda (también cuando agenda la IA). */
  onBookingUpdated?: (data: { bookingId: string }) => void;
  /** Se llama tras RECONECTAR (no en la conexión inicial): catch-up con refetch. */
  onReconnect?: () => void;
};

/**
 * Suscripción SSE de la bandeja (contrato sse.md). EventSource reconecta
 * solo; el servidor no garantiza replay, así que al reconectar el consumidor
 * debe refetch con `since=` (onReconnect).
 */
const subscribers = new Set<() => EventHandlers>();
let source: EventSource | null = null;

/** Una conexión por pestaña; se cierra al salir del último consumidor. */
export function subscribeLiveEvents(getHandlers: () => EventHandlers): () => void {
  subscribers.add(getHandlers);
  if (!source) {
    const connection = new EventSource("/api/events");
    source = connection;
    let hadError = false;

    const notify = (callback: keyof EventHandlers, data?: unknown) => {
      if (source !== connection) return;
      for (const subscriber of subscribers) {
        try {
          subscriber()[callback]?.(data as never);
        } catch {
          // Un consumidor defectuoso no interrumpe los demás.
        }
      }
    };
    const events = {
      "message.new": "onMessageNew",
      "message.status": "onMessageStatus",
      "message.updated": "onMessageUpdated",
      "conversation.updated": "onConversationUpdated",
      "conversation.cleared": "onConversationCleared",
      "contact.avatar.updated": "onContactAvatarUpdated",
      "conversation.deleted": "onConversationDeleted",
      "lab.run": "onLabRun",
      "booking.updated": "onBookingUpdated",
    } as const;
    for (const [event, callback] of Object.entries(events)) {
      connection.addEventListener(event, (message) => {
        let data: unknown;
        try {
          data = JSON.parse((message as MessageEvent).data);
        } catch {
          return;
        }
        notify(callback, data);
      });
    }

    connection.onerror = () => {
      hadError = true;
    };
    connection.onopen = () => {
      if (hadError) {
        hadError = false;
        notify("onReconnect");
      }
    };
  }

  return () => {
    subscribers.delete(getHandlers);
    if (subscribers.size === 0) {
      source?.close();
      source = null;
    }
  };
}
