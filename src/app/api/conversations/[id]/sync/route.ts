import { apiError, withAuth } from "@/lib/api";
import { getConversation } from "@/server/inbox/queries";
import { singleReadyWhatsappWebAccount, startWhatsappWebConversationSync,
  whatsappWebConversationSyncStatus } from "@/server/whatsapp-web/client";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string }> };

export const GET = withAuth(async (session, _req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  if (!await getConversation(session.organizationId, id)) return apiError(404, "not_found", "Conversación no encontrada");
  return Response.json({ sync: whatsappWebConversationSyncStatus(session.organizationId, id) });
});

export const POST = withAuth(async (session, _req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const row = await getConversation(session.organizationId, id);
  if (!row) return apiError(404, "not_found", "Conversación no encontrada");
  const accountId = row.conversation.whatsappWebAccountId ?? singleReadyWhatsappWebAccount(session.organizationId);
  if (row.conversation.channel !== "whatsapp" || !accountId) {
    return apiError(409, "not_ready", "Este chat necesita una línea de WhatsApp Web conectada para sincronizar su historial");
  }
  const result = startWhatsappWebConversationSync({ organizationId: session.organizationId, conversationId: id,
    accountId, identity: row.contact.waIdentity, phone: row.contact.phone, isGroup: row.contact.isGroup });
  if ("error" in result) return apiError(409, result.error, result.error === "busy"
    ? "Ya hay dos chats sincronizándose. Espera a que termine uno."
    : "La línea de WhatsApp de este chat no está conectada");
  return Response.json(result, { status: 202 });
});
