import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { getConversation } from "@/server/inbox/queries";
import { getWhatsappWebAccount } from "@/server/whatsapp-web/accounts";
import {
  getWhatsappWebMessageReactions,
  reactToWhatsappWebMessage,
} from "@/server/whatsapp-web/client";
import { reactWhatsappRustMessage } from "@/server/whatsapp-rust/client";
import { WHATSAPP_REACTION_OPTIONS } from "@/lib/whatsapp-reactions";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; messageId: string }> };

const allowedEmojis = new Set<string>(
  WHATSAPP_REACTION_OPTIONS.map(({ emoji }) => emoji)
);
const reactionSchema = z.object({
  // Una cadena vacía quita la reacción propia, como en WhatsApp Web.
  emoji: z.string().max(16).refine((emoji) => emoji === "" || allowedEmojis.has(emoji)),
});

async function targetFor(
  organizationId: string,
  conversationId: string,
  messageId: string
) {
  const row = await getConversation(organizationId, conversationId);
  if (!row) return {
    ok: false as const,
    response: apiError(404, "not_found", "Conversación no encontrada"),
  };
  const accountId = row.conversation.whatsappWebAccountId;
  if (row.conversation.channel !== "whatsapp" || !accountId) {
    return {
      ok: false as const,
      response: apiError(409, "reactions_unavailable", "Las reacciones están disponibles en conversaciones vinculadas a WhatsApp Web"),
    };
  }

  const [message] = await getDb()
    .select({ waMessageId: schema.message.waMessageId })
    .from(schema.message)
    .where(and(
      eq(schema.message.organizationId, organizationId),
      eq(schema.message.conversationId, conversationId),
      eq(schema.message.id, messageId)
    ))
    .limit(1);

  if (!message) return {
    ok: false as const,
    response: apiError(404, "not_found", "Mensaje no encontrado"),
  };
  if (!message.waMessageId?.startsWith(`web:${accountId}:`)) {
    return {
      ok: false as const,
      response: apiError(409, "reactions_unavailable", "Este mensaje no se puede reaccionar desde WhatsApp Web"),
    };
  }
  const account = await getWhatsappWebAccount(organizationId, accountId);
  return {
    ok: true as const,
    accountId,
    connector: account?.connector ?? "web",
    waMessageId: message.waMessageId,
  };
}

export const GET = withAuth(async (session, _req: Request, context: Params) => {
  const { id, messageId } = await context.params;
  const target = await targetFor(session.organizationId, id, messageId);
  if (!target.ok) return target.response;
  if (target.connector === "rust") return Response.json({ reactions: [] });
  try {
    const reactions = await getWhatsappWebMessageReactions({
      organizationId: session.organizationId,
      accountId: target.accountId,
      waMessageId: target.waMessageId,
    });
    return Response.json({ reactions });
  } catch (error) {
    return apiError(
      502,
      "whatsapp_reaction_failed",
      error instanceof Error ? error.message : "No se pudieron consultar las reacciones"
    );
  }
});

export const POST = withAuth(async (session, req: Request, context: Params) => {
  const { id, messageId } = await context.params;
  const parsed = await parseBody(req, reactionSchema);
  if (!parsed.ok) return parsed.response;
  const target = await targetFor(session.organizationId, id, messageId);
  if (!target.ok) return target.response;
  try {
    if (target.connector === "rust") {
      await reactWhatsappRustMessage({
        accountId: target.accountId,
        waMessageId: target.waMessageId,
        emoji: parsed.data.emoji,
      });
    } else {
      await reactToWhatsappWebMessage({
        organizationId: session.organizationId,
        accountId: target.accountId,
        waMessageId: target.waMessageId,
        emoji: parsed.data.emoji,
      });
    }
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(
      502,
      "whatsapp_reaction_failed",
      error instanceof Error ? error.message : "No se pudo enviar la reacción"
    );
  }
});
