import type { MessageDto } from "@/lib/types";

/** Ordena mensajes por su hora de WhatsApp, no por el orden de llegada SSE. */
export function ordenarMensajes(messages: MessageDto[]): MessageDto[] {
  return [...messages].sort((a, b) => {
    const timeA = Date.parse(a.createdAt);
    const timeB = Date.parse(b.createdAt);
    if (!Number.isFinite(timeA) || !Number.isFinite(timeB)) return 0;
    return timeA - timeB;
  });
}

/** Une refetches y eventos tardíos sin perder mensajes ya vistos ni duplicarlos. */
export function combinarMensajes(
  current: MessageDto[],
  incoming: MessageDto[]
): MessageDto[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return ordenarMensajes([...byId.values()]);
}
