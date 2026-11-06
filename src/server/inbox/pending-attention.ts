import { getSql } from "@/lib/db";
import { AWAY_MESSAGE } from "@/lib/away-mode";
import { isClosingAcknowledgement, type PendingAttentionItem } from "@/lib/pending-attention";
import { redactConversationText } from "@/lib/conversation-redaction";
import { esSolicitudSoporteCuenta } from "@/server/bot/support-intent";
type PendingRow = { id: string; name: string; line: string | null; at: Date; text: string | null; handoff_reason: string | null; after_away: number };

export async function pendingAttention(organizationId: string, page = 1) {
  const [rows] = await getSql().query(`
    SELECT c.id, ct.name, wa.label AS line, COALESCE(m.wa_timestamp,m.created_at) AS at,
      LEFT(m.text,500) AS text, c.handoff_reason,
      EXISTS(SELECT 1 FROM away_reply ar WHERE ar.organization_id=c.organization_id
        AND ar.conversation_id=c.id AND ar.status='sent') AS after_away
    FROM conversation c
    JOIN contact ct ON ct.organization_id=c.organization_id AND ct.id=c.contact_id
    LEFT JOIN whatsapp_web_account wa ON wa.organization_id=c.organization_id AND wa.id=c.whatsapp_web_account_id
    JOIN message m ON m.organization_id=c.organization_id AND m.id=(
      SELECT mi.id FROM message mi WHERE mi.organization_id=c.organization_id
        AND mi.conversation_id=c.id AND mi.direction='in'
      ORDER BY COALESCE(mi.wa_timestamp,mi.created_at) DESC,mi.created_at DESC,mi.id DESC LIMIT 1)
    WHERE c.organization_id=? AND c.channel='whatsapp' AND c.is_test=0
      AND ct.is_group=0 AND ct.is_reseller=0 AND ct.exclude_from_google_sync=0
      AND c.last_inbound_at >= UTC_TIMESTAMP() - INTERVAL 30 DAY
      AND COALESCE(m.wa_timestamp,m.created_at) >= UTC_TIMESTAMP() - INTERVAL 30 DAY
      AND NOT EXISTS(SELECT 1 FROM message mo WHERE mo.organization_id=c.organization_id
        AND mo.conversation_id=c.id AND mo.direction='out' AND mo.status<>'failed'
        AND COALESCE(mo.wa_timestamp,mo.created_at)>=COALESCE(m.wa_timestamp,m.created_at)
        AND NOT (mo.ai_generated=1 AND COALESCE(mo.text,'')=?))
    ORDER BY at ASC,c.id ASC`, [organizationId, AWAY_MESSAGE]);
  const items: PendingAttentionItem[] = (rows as PendingRow[]).filter((row) => !isClosingAcknowledgement(row.text)).map((row) => ({
    conversationId: row.id, name: row.name, line: row.line, receivedAt: row.at.toISOString(),
    reason: /\bc[oó]digo\b|\botp\b/i.test(row.text ?? "") ? "codigo"
      : row.handoff_reason === "soporte" || esSolicitudSoporteCuenta(row.text) ? "soporte" : "venta",
    preview: redactConversationText(row.text ?? "Mensaje multimedia pendiente", 120), afterAway: Boolean(row.after_away),
  }));
  const priority = { codigo: 0, soporte: 1, venta: 2 };
  items.sort((a, b) => priority[a.reason] - priority[b.reason] || a.receivedAt.localeCompare(b.receivedAt) || a.conversationId.localeCompare(b.conversationId));
  const pages = Math.max(1, Math.ceil(items.length / 20));
  const current = Math.min(page, pages);
  return { items: items.slice((current - 1) * 20, current * 20), total: items.length, page: current, pages };
}
