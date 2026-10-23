import { describe, expect, it } from "vitest";
import type { MessageDto } from "@/lib/types";
import { combinarMensajes, ordenarMensajes } from "@/lib/message-order";

function message(id: string, createdAt: string): MessageDto {
  return {
    id,
    conversationId: "conversation-1",
    direction: "in",
    type: "text",
    text: id,
    senderName: null,
    status: "delivered",
    error: null,
    aiGenerated: false,
    origin: "operator",
    replyToMessageId: null,
    replyToText: null,
    replyToSenderName: null,
    replyToType: null,
    editedAt: null,
    media: null,
    createdAt,
  };
}

describe("timeline de mensajes", () => {
  it("inserta en su lugar un mensaje viejo que llegó tarde por SSE", () => {
    const latest = message("latest", "2026-10-22T20:00:00.000Z");
    const late = message("late", "2026-10-22T18:00:00.000Z");

    expect(ordenarMensajes([latest, late]).map(({ id }) => id)).toEqual([
      "late",
      "latest",
    ]);
  });

  it("combina refetch/eventos por ID y conserva el orden cronológico", () => {
    const first = message("first", "2026-10-22T18:00:00.000Z");
    const newer = message("newer", "2026-10-22T20:00:00.000Z");
    const refreshed = { ...first, text: "actualizado" };

    const result = combinarMensajes([newer], [first, refreshed]);

    expect(result.map(({ id }) => id)).toEqual(["first", "newer"]);
    expect(result[0]?.text).toBe("actualizado");
  });
});
