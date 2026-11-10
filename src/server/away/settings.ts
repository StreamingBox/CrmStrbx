import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { commercialBlockedByAway, DEFAULT_AWAY_SETTINGS, type AwaySettings } from "@/lib/away-mode";

export async function getAwaySettings(organizationId: string): Promise<AwaySettings> {
  const [row] = await getDb().select().from(schema.awaySetting)
    .where(scoped(schema.awaySetting.organizationId, organizationId)).limit(1);
  return row ?? { ...DEFAULT_AWAY_SETTINGS };
}

export async function awayBlocksCommercial(organizationId: string, inboundAt: Date | null, explicitlyResumedAt?: Date | null): Promise<boolean> {
  return commercialBlockedByAway(await getAwaySettings(organizationId), inboundAt, explicitlyResumedAt);
}

export async function setAwaySettings(organizationId: string, enabled: boolean): Promise<AwaySettings> {
  return getDb().transaction(async (tx) => {
    await tx.insert(schema.awaySetting).ignore().values({ organizationId });
    const [current] = await tx.select().from(schema.awaySetting)
      .where(scoped(schema.awaySetting.organizationId, organizationId)).for("update").limit(1);
    if (!current) throw new Error("No se pudo leer disponibilidad");
    if (current.enabled === enabled) return current;
    // WhatsApp y las columnas DATETIME trabajan con precisión de segundos.
    const now = new Date(Math.floor(Date.now() / 1000) * 1000);
    const next = { ...current, enabled, updatedAt: now,
      ...(enabled ? { activationId: newId("awayActivation"), activatedAt: now } : { resumedAt: now }) };
    await tx.update(schema.awaySetting).set(next).where(scoped(schema.awaySetting.organizationId, organizationId));
    await tx.update(schema.awayReply).set({ status: "skipped", leaseUntil: null, updatedAt: now })
      .where(scoped(schema.awayReply.organizationId, organizationId, eq(schema.awayReply.status, "pending")));
    await tx.update(schema.awayReply).set({ status: "needs_review", leaseUntil: null, updatedAt: now })
      .where(scoped(schema.awayReply.organizationId, organizationId, eq(schema.awayReply.status, "sending")));
    // La ausencia no debe fabricar una respuesta tardía al regresar.
    const liveChats = tx.select({ id: schema.conversation.id }).from(schema.conversation)
      .where(scoped(schema.conversation.organizationId, organizationId, eq(schema.conversation.isTest, false), eq(schema.conversation.channel, "whatsapp")));
    await tx.update(schema.dispatch).set({ status: "descartado", leasedUntil: null, updatedAt: now })
      .where(scoped(schema.dispatch.organizationId, organizationId, inArray(schema.dispatch.conversationId, liveChats), eq(schema.dispatch.status, "pendiente")));
    await tx.update(schema.marketplaceGreeting).set({ status: "skipped", leaseUntil: null, updatedAt: now })
      .where(scoped(schema.marketplaceGreeting.organizationId, organizationId, eq(schema.marketplaceGreeting.status, "pending")));
    return next;
  });
}
