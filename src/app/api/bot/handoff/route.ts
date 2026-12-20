import { and, eq, isNull, sql } from "drizzle-orm";
import { auditAutomation, automationToken } from "@/server/dispatch/audit";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { apiError, parseBody } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { publish } from "@/server/events/bus";
import { modelHandoffDetail, toHandoffReason, type ModelHandoffDetail } from "@/server/bot/handoff";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  conversationId: z.string().min(1),
  /**
   * Texto libre a propósito: el catálogo se aplica después, con fallback
   * (ver `server/bot/handoff`). Un motivo raro no puede costar el handoff.
   */
  reason: z.string().optional(),
  contextToken: z.string().max(120).optional(),
});

/**
 * Handoff pedido por el cerebro externo: pausa la IA y deja la conversación
 * para un humano. Idempotente — solo escribe en la transición, así que
 * reintentar no pisa la hora ni el motivo original.
 *
 * Es la misma pausa que el toggle de la bandeja, y publica el mismo evento,
 * así que la app lo ve en vivo sin refrescar.
 */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;

  const organizationId = await resolveInstanceOrg();
  if (!organizationId) {
    return apiError(409, "no_org", "La instancia aún no tiene organización");
  }

  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;

  const db = getDb();
  const rows = await db
    .select({
      id: schema.conversation.id,
      handoffAt: schema.conversation.handoffAt,
    })
    .from(schema.conversation)
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, body.data.conversationId)
      )
    )
    .limit(1);
  const conv = rows[0];
  if (!conv) return apiError(404, "not_found", "Conversación no encontrada");
  if (body.data.contextToken && body.data.contextToken !== await automationToken(organizationId, conv.id)) return apiError(409, "reply_superseded", "El turno cambió; no se aplicó el escalado anterior.");

  if (!conv.handoffAt) {
    const [updated] = await db
      .update(schema.conversation)
      .set({
        aiEnabled: false,
        aiControlVersion: sql`${schema.conversation.aiControlVersion}+1`,
        handoffAt: new Date(),
        handoffReason: toHandoffReason(body.data.reason),
        updatedAt: new Date(),
      })
      .where(and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, conv.id),
        isNull(schema.conversation.handoffAt)
      ));
    if (updated.affectedRows === 1) {
      const detail = detalleDeEscalado(body.data.reason);
      await auditAutomation(organizationId, `model_handoff:${detail}`, conv.id);
      publish(organizationId, {
        type: "conversation.updated",
        data: {
          conversation: { id: conv.id },
          attentionRequired: { reason: detail },
        },
      });
    }
  }
  return Response.json({ ok: true });
}

function detalleDeEscalado(raw: string | undefined): ModelHandoffDetail {
  const detail = modelHandoffDetail(raw);
  if (detail) return detail;
  const reason = raw?.trim().toLowerCase();
  if (reason === "cliente") return "customer_request";
  if (reason === "soporte") return "account_support";
  if (reason === "renovacion") return "renewal";
  if (reason === "error") return "provider_error";
  if (reason === "ventana") return "outside_window";
  if (reason === "hostilidad") return "hostility";
  return "unclassified";
}
