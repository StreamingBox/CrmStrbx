import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { canSendMarketplaceGreeting, isMarketplaceOpening } from "@/lib/marketplace-greeting";
import { usesWhatsappWeb } from "@/server/whatsapp/transport";
import { marketplaceGreetingEnabled, marketplaceGreetingText } from "./settings";
import { greetingContext } from "./repository";
import { wakeMarketplaceGreetingWorker } from "./worker";
import { isWhatsappWebAutomationPaused } from "@/server/whatsapp-web/suspension";
import { getAwaySettings } from "@/server/away/settings";
import { commercialBlockedByAway } from "@/lib/away-mode";

type GreetingInput = {
  organizationId: string; conversationId: string; type: string;
  text: string | null; historicalSync?: boolean;
};

/** El historial pudo guardar primero el mensaje; su evento vivo aún puede habilitar el saludo. */
export async function enqueueGreetingForLiveDuplicate(input: GreetingInput & { waMessageId: string }): Promise<boolean> {
  if (!marketplaceGreetingEnabled() || !usesWhatsappWeb() || input.historicalSync || input.type !== "text" || !isMarketplaceOpening(input.text)) return false;
  try {
    const [original] = await getDb().select({ id: schema.message.id }).from(schema.message)
      .where(scoped(schema.message.organizationId, input.organizationId,
        eq(schema.message.conversationId, input.conversationId), eq(schema.message.waMessageId, input.waMessageId))).limit(1);
    return original ? enqueueMarketplaceGreeting({ ...input, messageId: original.id }) : false;
  } catch {
    console.error("[marketplace-greeting] no se pudo revisar el evento vivo duplicado");
    return false;
  }
}

/** Solo se invoca tras persistir una entrada nueva; nunca desde la importación histórica. */
export async function enqueueMarketplaceGreeting(input: GreetingInput & { messageId: string }): Promise<boolean> {
  if (!marketplaceGreetingEnabled() || !usesWhatsappWeb() || input.historicalSync ||
    input.type !== "text" || !isMarketplaceOpening(input.text)) return false;
  try {
    const availability = await getAwaySettings(input.organizationId);
    if (availability.enabled) return false;
    const context = await greetingContext(input.organizationId, input.conversationId);
    if (commercialBlockedByAway(availability, context?.firstMessage?.timestamp ?? null)) return false;
    if (isWhatsappWebAutomationPaused(context?.lineId)) return false;
    if (!canSendMarketplaceGreeting(context, input.messageId) || !context?.lineId) return false;
    if (!await marketplaceGreetingText(input.organizationId)) return false;
    await getDb().insert(schema.marketplaceGreeting).values({
      organizationId: input.organizationId, conversationId: input.conversationId,
      inboundMessageId: input.messageId, sourceWhatsappWebAccountId: context.lineId,
      nextAttemptAt: new Date(Date.now() + 600),
    }).onDuplicateKeyUpdate({ set: { conversationId: sql`${schema.marketplaceGreeting.conversationId}` } });
    const [job] = await getDb().select({ inboundMessageId: schema.marketplaceGreeting.inboundMessageId })
      .from(schema.marketplaceGreeting).where(scoped(schema.marketplaceGreeting.organizationId, input.organizationId,
        eq(schema.marketplaceGreeting.conversationId, input.conversationId))).limit(1);
    if (job?.inboundMessageId !== input.messageId) return false;
    wakeMarketplaceGreetingWorker();
    return true;
  } catch {
    console.error("[marketplace-greeting] no se pudo registrar el saludo inicial");
    return false;
  }
}
