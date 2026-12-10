/** Reacciones rápidas disponibles en el selector del hilo. */
export const WHATSAPP_REACTION_OPTIONS = [
  { emoji: "❤️", label: "Amor" },
  { emoji: "😮", label: "Sorpresa" },
  { emoji: "😂", label: "Risa" },
  { emoji: "👍", label: "Me gusta" },
  { emoji: "💔", label: "Corazón roto" },
  { emoji: "😢", label: "Tristeza" },
  { emoji: "🤩", label: "Emoción" },
  { emoji: "😩", label: "Frustración" },
  { emoji: "🙏", label: "Gracias" },
  { emoji: "😍", label: "Me encanta" },
  { emoji: "🥰", label: "Cariño" },
  { emoji: "👏", label: "Aplausos" },
  { emoji: "🔥", label: "Fuego" },
  { emoji: "🎉", label: "Celebración" },
  { emoji: "✅", label: "Listo" },
  { emoji: "🤔", label: "Pensando" },
  { emoji: "👀", label: "Mirando" },
  { emoji: "😊", label: "Sonrisa" },
  { emoji: "😭", label: "Llorando" },
  { emoji: "💯", label: "Cien" },
  { emoji: "🤝", label: "Acuerdo" },
  { emoji: "🙌", label: "Celebrar" },
] as const;

export type WhatsappReactionEmoji =
  (typeof WHATSAPP_REACTION_OPTIONS)[number]["emoji"];

export type WhatsappMessageReactionDto = {
  emoji: string;
  count: number;
  hasReactionByMe: boolean;
};

/** Normaliza el agregado serializado por WhatsApp Web antes de mostrarlo. */
export function normalizeWhatsappMessageReactions(value: unknown): WhatsappMessageReactionDto[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((entry): WhatsappMessageReactionDto[] => {
    if (!entry || typeof entry !== "object") return [];
    const reaction = entry as Record<string, unknown>;
    const emoji = typeof reaction.aggregateEmoji === "string"
      ? reaction.aggregateEmoji
      : typeof reaction.emoji === "string"
        ? reaction.emoji
        : "";
    if (!emoji) return [];

    const count = Array.isArray(reaction.senders)
      ? reaction.senders.length
      : typeof reaction.count === "number" && Number.isFinite(reaction.count)
        ? Math.max(0, Math.floor(reaction.count))
        : 0;
    return [{ emoji, count, hasReactionByMe: reaction.hasReactionByMe === true }];
  });
}
