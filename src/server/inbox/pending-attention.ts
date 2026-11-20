import { and, eq, inArray } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import { AWAY_MESSAGE } from "@/lib/away-mode";
import { isClosingAcknowledgement, type PendingAttentionItem } from "@/lib/pending-attention";
import { redactConversationText } from "@/lib/conversation-redaction";
import { motivoAtencionCuenta } from "@/server/bot/support-intent";
import { findRenewalOrder } from "@/lib/renewal-intent";
type PendingRow = { id: string; inbound_message_id: string; name: string; line: string | null; at: Date; pending_since: Date | null; text: string | null; handoff_reason: string | null; ai_enabled: number; after_away: number; automation_reason: string | null; stock_unconfirmed: number; unread_count: number; reopened_after_review: number };
type PendingCandidate = { item: PendingAttentionItem; orderAt: string; text: string };

function pendingReason(row: PendingRow): PendingAttentionItem["reason"] {
  if (/\bc[oó]digo\b|\botp\b/i.test(row.text ?? "")) return "codigo";
  const inferred = motivoAtencionCuenta(row.text);
  if (inferred) return inferred;
  if (row.handoff_reason === "soporte" || row.handoff_reason === "renovacion") return row.handoff_reason;
  return "venta";
}

function automationReason(row: PendingRow, reason: PendingAttentionItem["reason"]) {
  if (reason === "renovacion") return "renewal_request";
  if (reason === "soporte") return "account_support";
  if (row.automation_reason === "netflix_code_review") return row.automation_reason;
  if (row.stock_unconfirmed && row.handoff_reason === "modelo") return "stock_unconfirmed";
  if (row.handoff_reason === "soporte") return "account_support";
  if (row.handoff_reason === "manual_reply") return "chat_paused";
  if (row.ai_enabled === 0 && !row.automation_reason) return "chat_paused";
  return row.automation_reason;
}

export async function pendingAttentionCandidates(organizationId: string): Promise<PendingCandidate[]> {
  const [rows] = await getSql().query(`
    WITH request_scope AS (SELECT ? AS organization_id, ? AS away_message)
    SELECT c.id, m.id AS inbound_message_id, ct.name, wa.label AS line,
      c.unread_count AS unread_count,
      (c.attention_reviewed_message_id IS NOT NULL) AS reopened_after_review,
      COALESCE(m.wa_timestamp,m.created_at) AS at,
      COALESCE((SELECT MIN(COALESCE(mi.wa_timestamp,mi.created_at)) FROM message mi
        WHERE mi.organization_id=c.organization_id AND mi.conversation_id=c.id AND mi.direction='in'
          AND COALESCE(mi.wa_timestamp,mi.created_at)>=UTC_TIMESTAMP()-INTERVAL 30 DAY
          AND COALESCE(mi.wa_timestamp,mi.created_at)>COALESCE((SELECT MAX(COALESCE(mo.wa_timestamp,mo.created_at)) FROM message mo
            WHERE mo.organization_id=c.organization_id AND mo.conversation_id=c.id AND mo.direction='out' AND mo.status<>'failed'
              AND NOT(mo.ai_generated=1 AND COALESCE(mo.text,'')=(SELECT away_message FROM request_scope))), '2000-01-01')
          AND COALESCE(mi.wa_timestamp,mi.created_at)>COALESCE((SELECT COALESCE(mr.wa_timestamp,mr.created_at) FROM message mr
            WHERE mr.organization_id=c.organization_id AND mr.id=c.attention_reviewed_message_id), '2000-01-01')),
        COALESCE(m.wa_timestamp,m.created_at)) AS pending_since,
      LEFT(m.text,500) AS text, c.handoff_reason, c.ai_enabled,
      (SELECT ae.reason FROM automation_event ae WHERE ae.organization_id=c.organization_id AND ae.conversation_id=c.id
        AND (ae.message_id=m.id OR (ae.message_id IS NULL AND ae.created_at>=m.created_at))
        ORDER BY ae.created_at DESC,ae.id DESC LIMIT 1) AS automation_reason,
      EXISTS(SELECT 1 FROM automation_event ae WHERE ae.organization_id=c.organization_id AND ae.conversation_id=c.id
        AND ae.reason='stock_unconfirmed' AND ae.created_at>=m.created_at
        AND (c.ai_resumed_at IS NULL OR ae.created_at>=c.ai_resumed_at)) AS stock_unconfirmed,
      EXISTS(SELECT 1 FROM away_reply ar WHERE ar.organization_id=c.organization_id
        AND ar.conversation_id=c.id AND ar.status='sent'
        AND ar.created_at>COALESCE((SELECT MAX(mo.created_at) FROM message mo WHERE mo.organization_id=c.organization_id
          AND mo.conversation_id=c.id AND mo.direction='out' AND mo.status<>'failed'
          AND NOT EXISTS(SELECT 1 FROM away_reply ar2 WHERE ar2.organization_id=c.organization_id AND ar2.outgoing_message_id=mo.id)), '2000-01-01')
        AND ar.created_at>=COALESCE((SELECT mr.created_at FROM message mr WHERE mr.organization_id=c.organization_id
          AND mr.id=c.attention_reviewed_message_id), '2000-01-01')) AS after_away
    FROM conversation c
    JOIN contact ct ON ct.organization_id=c.organization_id AND ct.id=c.contact_id
    LEFT JOIN whatsapp_web_account wa ON wa.organization_id=c.organization_id AND wa.id=c.whatsapp_web_account_id
    JOIN message m ON m.organization_id=c.organization_id AND m.id=(
      SELECT mi.id FROM message mi WHERE mi.organization_id=c.organization_id
        AND mi.conversation_id=c.id AND mi.direction='in'
      ORDER BY COALESCE(mi.wa_timestamp,mi.created_at) DESC,mi.created_at DESC,mi.id DESC LIMIT 1)
    WHERE c.organization_id=(SELECT organization_id FROM request_scope) AND c.channel='whatsapp' AND c.is_test=0
      AND ct.is_group=0 AND ct.is_system=0 AND ct.is_reseller=0 AND ct.exclude_from_google_sync=0
      AND c.hidden_at IS NULL
      AND c.last_inbound_at >= UTC_TIMESTAMP() - INTERVAL 30 DAY
      AND COALESCE(m.wa_timestamp,m.created_at) >= UTC_TIMESTAMP() - INTERVAL 30 DAY
      AND (c.attention_reviewed_message_id IS NULL OR c.attention_reviewed_message_id<>m.id)
      AND NOT EXISTS(SELECT 1 FROM message mo WHERE mo.organization_id=c.organization_id
        AND mo.conversation_id=c.id AND mo.direction='out' AND mo.status<>'failed'
        AND COALESCE(mo.wa_timestamp,mo.created_at)>=COALESCE(m.wa_timestamp,m.created_at)
        AND NOT (mo.ai_generated=1 AND COALESCE(mo.text,'')=(SELECT away_message FROM request_scope)))
      ORDER BY pending_since ASC,c.id ASC`, [organizationId, AWAY_MESSAGE]);
  const items: PendingCandidate[] = (rows as PendingRow[]).filter((row) => !isClosingAcknowledgement(row.text)).map((row) => {
    const reason = pendingReason(row);
    return { orderAt: (row.pending_since ?? row.at).toISOString(), text: row.text ?? "", item: {
      conversationId: row.id, name: row.name, line: row.line, receivedAt: row.at.toISOString(),
      latestInboundMessageId: row.inbound_message_id,
      reason,
      preview: redactConversationText(row.text ?? "Mensaje multimedia pendiente", 120), afterAway: Boolean(row.after_away),
      unreadCount: Math.max(0, Number(row.unread_count) || 0),
      reopenedAfterReview: Boolean(row.reopened_after_review),
      automationReason: automationReason(row, reason),
    } };
  });
  const priority = { codigo: 0, soporte: 1, renovacion: 2, venta: 3 };
  items.sort((a, b) => priority[a.item.reason] - priority[b.item.reason] || a.orderAt.localeCompare(b.orderAt) || a.item.conversationId.localeCompare(b.item.conversationId));
  return items;
}

export async function pendingAttention(organizationId: string, page = 1, afterAway = false) {
  const items = (await pendingAttentionCandidates(organizationId)).filter(({ item }) => !afterAway || item.afterAway);
  const pages = Math.max(1, Math.ceil(items.length / 20));
  const current = Math.min(page, pages);
  const visible = items.slice((current - 1) * 20, current * 20);
  const renewalIds = visible.filter(({ item }) => item.reason === "renovacion").map(({ item }) => item.conversationId);
  const s = schema.saleReminder;
  const orders = renewalIds.length ? await getDb().select({
    conversationId: s.conversationId, platform: s.platformName, expiresOn: s.expiresOn,
    orderCode: s.orderCode, createdAt: s.createdAt,
  }).from(s).where(and(eq(s.organizationId, organizationId), inArray(s.conversationId, renewalIds))) : [];
  return { items: visible.map(({ item, text }) => item.reason === "renovacion"
    ? { ...item, renewalOrder: findRenewalOrder(text, item.receivedAt, orders.filter((row) => row.conversationId === item.conversationId)) }
    : item), total: items.length, page: current, pages };
}

export async function pendingAttentionSnapshot(organizationId: string, afterAway = false) {
  const items = (await pendingAttentionCandidates(organizationId)).filter(({ item }) => !afterAway || item.afterAway);
  return {
    total: items.length,
    items: items.map(({ item }) => ({ conversationId: item.conversationId, latestInboundMessageId: item.latestInboundMessageId })),
  };
}

export async function markPendingAttention(
  organizationId: string,
  snapshots: Array<{ conversationId: string; latestInboundMessageId: string }>
): Promise<number> {
  const candidates = await pendingAttentionCandidates(organizationId);
  const selected = new Map(snapshots.map((item) => [item.conversationId, item.latestInboundMessageId]));
  const chosen = candidates.filter(({ item }) => selected.get(item.conversationId) === item.latestInboundMessageId).map(({ item }) => item);
  let marked = 0;
  const db = getSql();
  for (let offset = 0; offset < chosen.length; offset += 100) {
    const batch = chosen.slice(offset, offset + 100);
    const pairCase = batch.map(() => "WHEN ? THEN ?").join(" ");
    const ids = batch.map((item) => item.conversationId);
    const params = [
      ...batch.flatMap((item) => [item.conversationId, item.latestInboundMessageId]),
      organizationId,
      ...ids,
      ...batch.flatMap((item) => [item.conversationId, item.latestInboundMessageId]),
    ];
    const [result] = await db.query(`
      UPDATE conversation
      SET attention_reviewed_message_id = CASE id ${pairCase} ELSE attention_reviewed_message_id END
      WHERE organization_id=? AND id IN (${ids.map(() => "?").join(",")})
        AND (SELECT mi.id FROM message mi WHERE mi.organization_id=conversation.organization_id
          AND mi.conversation_id=conversation.id AND mi.direction='in'
          ORDER BY COALESCE(mi.wa_timestamp,mi.created_at) DESC,mi.created_at DESC,mi.id DESC LIMIT 1)
          = CASE id ${pairCase} ELSE NULL END`, params);
    marked += Number((result as { affectedRows?: number }).affectedRows ?? 0);
  }
  return marked;
}
