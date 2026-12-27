import { z } from "zod";
import { parseBody, withAuth } from "@/lib/api";
import {
  getConversationReadTargets,
  markConversationsRead,
} from "@/server/inbox/queries";
import { performWhatsappWebChatAction } from "@/server/whatsapp-web/client";

export const dynamic = "force-dynamic";

const requestSchema = z.object({
  conversationIds: z.array(z.string().min(1).max(191)).min(1).max(500),
  syncWhatsappRead: z.boolean().optional(),
});

export const POST = withAuth(async (session, req: Request) => {
  const body = await parseBody(req, requestSchema);
  if (!body.ok) return body.response;

  const ids = [...new Set(body.data.conversationIds)];
  const targets = await getConversationReadTargets(
    session.organizationId,
    ids,
    body.data.syncWhatsappRead === true
  );
  let whatsappFailures = 0;
  const failedIds = new Set<string>();

  // También marcar como vistos en la sesión QR para que un cambio posterior
  // de WhatsApp no vuelva a pintar estos hilos como no leídos.
  for (let offset = 0; offset < targets.length; offset += 10) {
    await Promise.all(targets.slice(offset, offset + 10).map(async (target) => {
      if (target.channel !== "whatsapp" || !target.whatsappWebAccountId) return;
      try {
        await performWhatsappWebChatAction({
          organizationId: session.organizationId,
          accountId: target.whatsappWebAccountId,
          identity: target.identity,
          phone: target.phone,
          name: target.name,
          isGroup: target.isGroup,
          conversationId: target.id,
          unreadCount: target.unreadCount,
          action: "markRead",
        });
      } catch {
        whatsappFailures += 1;
        failedIds.add(target.id);
      }
    }));
  }

  const markedTargets = targets.filter((target) => target.unreadCount > 0 && !failedIds.has(target.id));
  const markedIds = await markConversationsRead(session.organizationId, markedTargets);
  return Response.json({
    marked: markedIds.length,
    whatsappFailures,
  });
});
