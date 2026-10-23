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
