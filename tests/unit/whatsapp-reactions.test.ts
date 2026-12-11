import { describe, expect, it } from "vitest";
import { normalizeWhatsappMessageReactions } from "@/lib/whatsapp-reactions";

describe("normalización de reacciones de WhatsApp", () => {
  it("conserva emoji, cantidad y si la reacción es propia", () => {
    expect(normalizeWhatsappMessageReactions([
      { aggregateEmoji: "❤️", senders: [{ id: "1" }, { id: "2" }], hasReactionByMe: true },
      { aggregateEmoji: "👍", senders: [{ id: "3" }], hasReactionByMe: false },
    ])).toEqual([
      { emoji: "❤️", count: 2, hasReactionByMe: true },
      { emoji: "👍", count: 1, hasReactionByMe: false },
    ]);
  });

  it("tolera colección vacía o elementos incompletos", () => {
    expect(normalizeWhatsappMessageReactions(undefined)).toEqual([]);
    expect(normalizeWhatsappMessageReactions([
      null,
      {},
      { emoji: "😂", count: 4, hasReactionByMe: true },
    ])).toEqual([{ emoji: "😂", count: 4, hasReactionByMe: true }]);
  });
});
