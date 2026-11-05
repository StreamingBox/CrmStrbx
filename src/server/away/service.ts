import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { canSendAway } from "@/lib/away-mode";
import { getAwaySettings } from "./settings";
import { awayContext } from "./repository";
import { wakeAwayWorker } from "./worker";
import { isWhatsappWebAutomationPaused } from "@/server/whatsapp-web/suspension";

/** true significa que el modo ausencia toma este turno, incluso si no debe avisarle. */
export async function handleAwayInbound(input: {
  organizationId: string; conversationId: string; messageId?: string; waMessageId?: string; historicalSync?: boolean;
}): Promise<boolean> {
  if (input.historicalSync) return false;
  try {
    const settings = await getAwaySettings(input.organizationId);
    if (!settings.enabled) return false;
    let messageId = input.messageId;
    if (!messageId && input.waMessageId) {
      const [message] = await getDb().select({ id: schema.message.id }).from(schema.message)
        .where(scoped(schema.message.organizationId, input.organizationId,
          eq(schema.message.conversationId, input.conversationId), eq(schema.message.waMessageId, input.waMessageId))).limit(1);
      messageId = message?.id;
    }
    if (!messageId) return true;
    const context = await awayContext(input.organizationId, input.conversationId, messageId);
    if (!canSendAway(settings, context) || isWhatsappWebAutomationPaused(context?.lineId)) return true;
    await getDb().insert(schema.awayReply).ignore().values({
      id: newId("awayReply"), organizationId: input.organizationId, activationId: settings.activationId!,
      conversationId: input.conversationId, inboundMessageId: messageId,
      sourceWhatsappWebAccountId: context!.lineId,
    });
    wakeAwayWorker();
    return true;
  } catch {
    // El entrante ya está guardado: no lo pierde ni dispara una respuesta a ciegas.
    console.error("[away] no se pudo revisar el aviso de ausencia");
    return true;
  }
}
