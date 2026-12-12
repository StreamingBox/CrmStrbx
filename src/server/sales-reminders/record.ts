import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { moveLeadToStage } from "@/server/leads/stage-history";
import { createLeadForContact } from "@/server/inbox/lead-activity";
import { publish } from "@/server/events/bus";
import { saleReminderDates, saleReminderDatesForExpiry } from "@/server/sales-reminders/dates";
import { SALE_REMINDER_EXCLUDED_SUBSCRIPTION_IDS, isSaleReminderExcluded, saleReminderExclusionReason } from "@/server/sales-reminders/exclusions";
import { usesWhatsappWeb } from "@/server/whatsapp/transport";
import { getPhoneNumberIdByOrg } from "@/server/whatsapp/credentials";
type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

export type ChatSaleRegistration = {
  organizationId: string;
  actorUserId: string;
  conversationId: string;
  orderId: number;
  orderCode: string;
  renewal?: { fromOrderId: number; expiresOn: string };
  items: Array<{
    subscriptionId: number;
    accountId: number;
    platformPriceId: number;
    platformName: string;
    durationDays: number;
  }>;
};

export type ChatSaleRegistrationResult =
  | {
      ok: true;
      registered: number;
      leadMoved: boolean;
      leadReason?: "lead_unavailable" | "client_stage_unavailable";
      reminders: Array<{
        subscriptionId: number;
        remindOn: string;
        expiresOn: string;
      }>;
    }
  | { ok: false; reason: "conversation_not_found" | "sale_conflict" };

export type ChatSaleFinalize = (input: {
  tx: Transaction;
  reminders: Array<{ subscriptionId: number; remindOn: string; expiresOn: string }>;
}) => Promise<void>;

export async function registerChatSale(
  input: ChatSaleRegistration,
  finalize?: ChatSaleFinalize
): Promise<ChatSaleRegistrationResult> {
  const db = getDb();
  const [conversation] = await db
    .select({
      id: schema.conversation.id,
      contactId: schema.conversation.contactId,
      isTest: schema.conversation.isTest,
      channel: schema.conversation.channel,
      isGroup: schema.contact.isGroup,
      whatsappWebAccountId: schema.conversation.whatsappWebAccountId,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      and(
        eq(schema.contact.id, schema.conversation.contactId),
        eq(schema.contact.organizationId, schema.conversation.organizationId)
      )
    )
    .where(
      scoped(
        schema.conversation.organizationId,
        input.organizationId,
        eq(schema.conversation.id, input.conversationId),
        eq(schema.conversation.channel, "whatsapp"),
        eq(schema.conversation.isTest, false)
      )
    )
    .limit(1);

  if (!conversation || conversation.isTest || conversation.isGroup) {
    return { ok: false, reason: "conversation_not_found" };
  }

  const soldAt = new Date();
  const sourceWhatsappWebAccountId = usesWhatsappWeb()
    ? conversation.whatsappWebAccountId
    : null;
  const sourcePhoneNumberId = usesWhatsappWeb()
    ? null
    : await getPhoneNumberIdByOrg(input.organizationId);
  const scheduled = input.items.map((item) => {
    const dates = input.renewal
      ? saleReminderDatesForExpiry(soldAt, item.durationDays, input.renewal.expiresOn)
      : saleReminderDates(soldAt, item.durationDays);
    return {
      ...item,
      ...dates,
      reminderExclusionReason: saleReminderExclusionReason(item.platformName, item.subscriptionId),
    };
  });
  const subscriptionIds = scheduled.map((item) => item.subscriptionId);
  const createdAt = new Date();

  const registration = await db.transaction(async (tx) => {
    const existing = await tx
      .select({
        subscriptionId: schema.saleReminder.subscriptionId,
        accountId: schema.saleReminder.accountId,
        conversationId: schema.saleReminder.conversationId,
        sourceWhatsappWebAccountId: schema.saleReminder.sourceWhatsappWebAccountId,
        sourcePhoneNumberId: schema.saleReminder.sourcePhoneNumberId,
        orderId: schema.saleReminder.orderId,
      })
      .from(schema.saleReminder)
      .where(
        scoped(
          schema.saleReminder.organizationId,
          input.organizationId,
          inArray(schema.saleReminder.subscriptionId, subscriptionIds)
        )
      );

    if (
      input.renewal
        ? existing.length !== scheduled.length || existing.some((row, index) => {
            const item = scheduled[index];
            return !item || row.conversationId !== input.conversationId ||
              (row.orderId !== input.renewal!.fromOrderId && row.orderId !== input.orderId) ||
              row.accountId !== item.accountId ||
              row.sourceWhatsappWebAccountId !== sourceWhatsappWebAccountId ||
              row.sourcePhoneNumberId !== sourcePhoneNumberId;
          })
        : existing.some(
            (row) =>
              row.conversationId !== input.conversationId ||
              row.sourceWhatsappWebAccountId !== sourceWhatsappWebAccountId ||
              row.sourcePhoneNumberId !== sourcePhoneNumberId
          )
    ) {
      return { ok: false as const, reason: "sale_conflict" as const };
    }

    const renewals = scheduled.filter((item) =>
      input.renewal || existing.some((row) => row.subscriptionId === item.subscriptionId && row.orderId !== input.orderId)
    );
    const firstSales = scheduled.filter((item) =>
      !existing.some((row) => row.subscriptionId === item.subscriptionId)
    );

    if (firstSales.length) {
      await tx.insert(schema.saleReminder).values(firstSales.map((item) => ({
          id: newId("saleReminder"),
          organizationId: input.organizationId,
          conversationId: input.conversationId,
          sourceWhatsappWebAccountId,
          sourcePhoneNumberId,
          orderId: input.orderId,
          orderCode: input.orderCode,
          subscriptionId: item.subscriptionId,
          accountId: item.accountId,
          platformPriceId: item.platformPriceId,
          platformName: item.platformName,
          durationDays: item.durationDays,
          soldOn: item.soldOn,
          expiresOn: item.expiresOn,
          remindOn: item.remindOn,
          status: item.reminderExclusionReason ? ("skipped" as const) : ("pending" as const),
          lastError: item.reminderExclusionReason,
          createdAt,
          updatedAt: createdAt,
        })));
    }

    // Streaming Box puede renovar una suscripción conservando su ID. En ese
    // caso actualizamos la fila única para que Códigos y el nuevo recordatorio
    // usen el vencimiento confirmado del pedido nuevo.
    for (const item of renewals) {
      await tx.update(schema.saleReminder).set({
        orderId: input.orderId,
        orderCode: input.orderCode,
        accountId: item.accountId,
        platformPriceId: item.platformPriceId,
        platformName: item.platformName,
        durationDays: item.durationDays,
        soldOn: item.soldOn,
        expiresOn: item.expiresOn,
        remindOn: item.remindOn,
        status: item.reminderExclusionReason ? "skipped" : "pending",
        attempts: 0,
        nextAttemptAt: null,
        leaseUntil: null,
        attemptedAt: null,
        sentAt: null,
        lastError: item.reminderExclusionReason,
        updatedAt: createdAt,
      }).where(scoped(
        schema.saleReminder.organizationId,
        input.organizationId,
        eq(schema.saleReminder.subscriptionId, item.subscriptionId),
        eq(schema.saleReminder.conversationId, input.conversationId),
      ));
    }

    // También desactiva filas previas si esta suscripción entró en la lista
    // de exclusión después de haberse programado.
    await tx
      .update(schema.saleReminder)
      .set({
        status: "skipped",
        nextAttemptAt: null,
        leaseUntil: null,
        lastError: "Recordatorio excluido por configuración de suscripción",
        updatedAt: createdAt,
      })
      .where(
        scoped(
          schema.saleReminder.organizationId,
          input.organizationId,
          inArray(schema.saleReminder.subscriptionId, [...SALE_REMINDER_EXCLUDED_SUBSCRIPTION_IDS]),
          inArray(schema.saleReminder.status, ["pending", "needs_review"])
        )
      );

    const stored = await tx
      .select({
        subscriptionId: schema.saleReminder.subscriptionId,
        conversationId: schema.saleReminder.conversationId,
        sourceWhatsappWebAccountId: schema.saleReminder.sourceWhatsappWebAccountId,
        sourcePhoneNumberId: schema.saleReminder.sourcePhoneNumberId,
        orderId: schema.saleReminder.orderId,
        platformName: schema.saleReminder.platformName,
        remindOn: schema.saleReminder.remindOn,
        expiresOn: schema.saleReminder.expiresOn,
      })
      .from(schema.saleReminder)
      .where(
        scoped(
          schema.saleReminder.organizationId,
          input.organizationId,
          inArray(schema.saleReminder.subscriptionId, subscriptionIds)
        )
      );

    if (
      stored.length !== scheduled.length ||
      stored.some(
        (row) =>
          row.conversationId !== input.conversationId ||
          row.orderId !== input.orderId ||
          row.sourceWhatsappWebAccountId !== sourceWhatsappWebAccountId ||
          row.sourcePhoneNumberId !== sourcePhoneNumberId
      )
    ) {
      return { ok: false as const, reason: "sale_conflict" as const };
    }

    const reminders = stored
      .filter(({ platformName, subscriptionId }) => !isSaleReminderExcluded(platformName, subscriptionId))
      .map(({ subscriptionId, remindOn, expiresOn }) => ({ subscriptionId, remindOn, expiresOn }));
    if (finalize) await finalize({ tx, reminders });

    return {
      ok: true as const,
      inserted: scheduled.length - existing.length,
      reminders,
    };
  });

  if (!registration.ok) return registration;

  let [lead] = await db
    .select({ id: schema.lead.id, stageId: schema.lead.stageId })
    .from(schema.lead)
    .where(
      scoped(
        schema.lead.organizationId,
        input.organizationId,
        eq(schema.lead.contactId, conversation.contactId)
      )
    )
    .limit(1);
  if (lead) {
    await db
      .update(schema.lead)
      .set({ lastActivityAt: soldAt, updatedAt: new Date() })
      .where(
        scoped(
          schema.lead.organizationId,
          input.organizationId,
          eq(schema.lead.id, lead.id)
        )
      );
  } else {
    // El chat puede existir desde antes de que se haya creado el lead.
    await createLeadForContact({
      organizationId: input.organizationId,
      contactId: conversation.contactId,
      at: soldAt,
      source: "sistema",
      actorUserId: input.actorUserId,
    });
    [lead] = await db
      .select({ id: schema.lead.id, stageId: schema.lead.stageId })
      .from(schema.lead)
      .where(
        scoped(
          schema.lead.organizationId,
          input.organizationId,
          eq(schema.lead.contactId, conversation.contactId)
        )
      )
      .limit(1);
  }
  if (!lead) {
    return {
      ok: true,
      registered: registration.inserted,
      leadMoved: false,
      leadReason: "lead_unavailable",
      reminders: registration.reminders,
    };
  }

  const stages = await db
    .select({ id: schema.pipelineStage.id, name: schema.pipelineStage.name, kind: schema.pipelineStage.kind })
    .from(schema.pipelineStage)
    .where(scoped(schema.pipelineStage.organizationId, input.organizationId))
    .orderBy(asc(schema.pipelineStage.position));
  const clientStage =
    stages.find(
      (stage) =>
        stage.kind !== "lost" && stage.name.trim().toLocaleLowerCase("es") === "cliente"
    ) ??
    stages.find((stage) => stage.kind === "won");

  if (!clientStage) {
    return {
      ok: true,
      registered: registration.inserted,
      leadMoved: false,
      leadReason: "client_stage_unavailable",
      reminders: registration.reminders,
    };
  }

  const moved = await moveLeadToStage({
    organizationId: input.organizationId,
    leadId: lead.id,
    toStageId: clientStage.id,
    actorUserId: input.actorUserId,
    source: "sistema",
  });
  if (!moved.ok) {
    return {
      ok: true,
      registered: registration.inserted,
      leadMoved: false,
      leadReason: "lead_unavailable",
      reminders: registration.reminders,
    };
  }

  publish(input.organizationId, {
    type: "conversation.updated",
    data: { conversation: { id: conversation.id } },
  });

  return {
    ok: true,
    registered: registration.inserted,
    leadMoved: true,
    reminders: registration.reminders,
  };
}
