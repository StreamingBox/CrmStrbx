import { asc, eq, gte, lte, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { rate, type ReminderAnalyticsBlockDto, type ReminderOutcomeDto, type ReminderPlatformDto } from "@/lib/analytics";
import type { ResolvedPeriod } from "@/server/analytics/period";
import { isSaleReminderExcluded } from "@/server/sales-reminders/exclusions";
import { SALE_REMINDER_ORDER_UNAVAILABLE_REASON } from "@/server/sales-reminders/reasons";

const sentConversation = sql.raw("`sale_reminder`.`conversation_id`");
const sentAt = sql.raw("`sale_reminder`.`sent_at`");
const sentPlatform = sql.raw("`sale_reminder`.`platform_name`");
const sentOrder = sql.raw("`sale_reminder`.`order_id`");

type Counts = { count: number; evaluated: number; pending: number; successes: number };
type PlatformCounts = { key: string; label: string; sent: number; response: Counts; renewal: Counts };

function outcome(counts: Counts): ReminderOutcomeDto {
  return {
    count: counts.count,
    successes: counts.successes,
    evaluated: counts.evaluated,
    pending: counts.pending,
    rate: rate(counts.successes, counts.evaluated),
  };
}

function freshCounts(): Counts {
  return { count: 0, evaluated: 0, pending: 0, successes: 0 };
}

/**
 * Mide respuestas en el mismo chat dentro de 7 días y nuevas ventas de la
 * misma plataforma/chat dentro de 30. Una venta o respuesta se atribuye al
 * aviso más reciente que la precedió; las tasas solo usan ventanas completas.
 */
export async function remindersBlock(
  organizationId: string,
  period: ResolvedPeriod,
  now = new Date()
): Promise<ReminderAnalyticsBlockDto> {
  const db = getDb();
  const [rows, unavailableRows] = await Promise.all([
    db.select({
      conversationId: schema.saleReminder.conversationId,
      subscriptionId: schema.saleReminder.subscriptionId,
      platformName: schema.saleReminder.platformName,
      sentAt: schema.saleReminder.sentAt,
      responded: sql<boolean>`exists (
        select 1 from message incoming
        where incoming.organization_id = ${organizationId}
          and incoming.conversation_id = ${sentConversation}
          and incoming.direction = 'in'
          and coalesce(incoming.wa_timestamp, incoming.created_at) >= ${sentAt}
          and coalesce(incoming.wa_timestamp, incoming.created_at) < date_add(${sentAt}, interval 7 day)
          and not exists (
            select 1 from sale_reminder newer
            where newer.organization_id = ${organizationId}
              and newer.conversation_id = ${sentConversation}
              and newer.status = 'sent'
              and newer.sent_at > ${sentAt}
              and newer.sent_at <= coalesce(incoming.wa_timestamp, incoming.created_at)
          )
      )`,
      renewed: sql<boolean>`exists (
        select 1 from sale_reminder next_sale
        where next_sale.organization_id = ${organizationId}
          and next_sale.conversation_id = ${sentConversation}
          and lower(trim(next_sale.platform_name)) = lower(trim(${sentPlatform}))
          and next_sale.order_id <> ${sentOrder}
          and next_sale.created_at >= ${sentAt}
          and next_sale.created_at < date_add(${sentAt}, interval 30 day)
          and not exists (
            select 1 from sale_reminder newer
            where newer.organization_id = ${organizationId}
              and newer.conversation_id = ${sentConversation}
              and lower(trim(newer.platform_name)) = lower(trim(${sentPlatform}))
              and newer.status = 'sent'
              and newer.sent_at > ${sentAt}
              and newer.sent_at <= next_sale.created_at
          )
      )`,
    })
    .from(schema.saleReminder)
    .where(
      scoped(
        schema.saleReminder.organizationId,
        organizationId,
        eq(schema.saleReminder.status, "sent"),
        gte(schema.saleReminder.sentAt, period.start),
        lt(schema.saleReminder.sentAt, period.end)
      )
    )
    .orderBy(asc(schema.saleReminder.platformName), asc(schema.saleReminder.sentAt)),
    db
      .select({ count: sql<number>`count(*)` })
      .from(schema.saleReminder)
      .where(scoped(
        schema.saleReminder.organizationId,
        organizationId,
        eq(schema.saleReminder.status, "skipped"),
        eq(schema.saleReminder.lastError, SALE_REMINDER_ORDER_UNAVAILABLE_REASON),
        gte(schema.saleReminder.remindOn, period.dto.from),
        lte(schema.saleReminder.remindOn, period.dto.to)
      )),
  ]);
  const notSentUnavailable = Number(unavailableRows[0]?.count ?? 0);

  const platformMap = new Map<string, PlatformCounts>();
  const response = freshCounts();
  const renewal = freshCounts();
  let sent = 0;
  const responseWindow = 7 * 86_400_000;
  const renewalWindow = 30 * 86_400_000;

  for (const row of rows) {
    if (!row.sentAt || isSaleReminderExcluded(row.platformName, row.subscriptionId)) continue;
    const key = row.platformName.trim();
    if (!key) continue;
    let platform = platformMap.get(key);
    if (!platform) {
      platform = { key, label: key, sent: 0, response: freshCounts(), renewal: freshCounts() };
      platformMap.set(key, platform);
    }
    platform.sent += 1;
    sent += 1;

    const age = now.getTime() - row.sentAt.getTime();
    if (row.responded) response.count += 1;
    if (row.responded) platform.response.count += 1;
    if (age >= responseWindow) {
      response.evaluated += 1;
      platform.response.evaluated += 1;
      if (row.responded) response.successes += 1;
      if (row.responded) platform.response.successes += 1;
    } else {
      response.pending += 1;
      platform.response.pending += 1;
    }

    if (row.renewed) renewal.count += 1;
    if (row.renewed) platform.renewal.count += 1;
    if (age >= renewalWindow) {
      renewal.evaluated += 1;
      platform.renewal.evaluated += 1;
      if (row.renewed) renewal.successes += 1;
      if (row.renewed) platform.renewal.successes += 1;
    } else {
      renewal.pending += 1;
      platform.renewal.pending += 1;
    }
  }

  const platforms = [...platformMap.values()]
    .map((platform): ReminderPlatformDto => ({
      key: platform.key,
      label: platform.label,
      sent: platform.sent,
      response: outcome(platform.response),
      renewal: outcome(platform.renewal),
    }))
    .sort((a, b) => b.sent - a.sent || a.label.localeCompare(b.label, "es"));

  return {
    period: period.dto,
    sent,
    notSentUnavailable,
    response: outcome(response),
    renewal: outcome(renewal),
    platforms,
    empty: platforms.length === 0 && notSentUnavailable === 0,
  };
}
