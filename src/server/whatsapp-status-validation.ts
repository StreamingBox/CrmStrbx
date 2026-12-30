import { z } from "zod";

/**
 * The Rust line keeps its historical database ID so existing chats stay linked.
 * Accept that one stable ID alongside the generated WhatsApp account IDs.
 */
export const whatsappStatusAccountIdsSchema = z.array(
  z.string().regex(/^(?:waweb_[a-z0-9]+|waweb_rust_pilot)$/)
).min(1).max(10).refine(
  (ids) => new Set(ids).size === ids.length,
  "No repitas líneas de WhatsApp."
);
