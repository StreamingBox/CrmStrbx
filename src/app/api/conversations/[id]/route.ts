import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { and, desc, eq } from "drizzle-orm";
import { AWAY_MESSAGE } from "@/lib/away-mode";
import { construirEventoOlvido } from "@/server/brains/contract";
import { avisarOlvido, rafagaDe, type ResultadoOlvido } from "@/server/brains/deliver";
import { leerConfigDespacho } from "@/server/brains/config";
import { destinoPermitidoParaAutoRespuesta } from "@/server/dispatch/phone-allowlist";
import { encolarDespacho } from "@/server/dispatch/outbox";
import { iniciarWorker, programarTanda } from "@/server/dispatch/worker";
import { awayBlocksCommercial, getAwaySettings } from "@/server/away/settings";
import { auditAutomation } from "@/server/dispatch/audit";
import { publish } from "@/server/events/bus";
import { eliminarConversacion } from "@/server/inbox/eliminar";
import { serializeConversation, getConversation, updateConversation } from "@/server/inbox/queries";
import { performWhatsappWebChatAction } from "@/server/whatsapp-web/client";
import { isWhatsappWebAutomationPaused, whatsappAutomationPauseMessage } from "@/server/whatsapp-web/suspension";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  aiEnabled: z.boolean().optional(),
  reactivate: z.boolean().optional(),
  resumePending: z.boolean().optional(),
  handoff: z.boolean().optional(),
  markRead: z.boolean().optional(),
  markUnread: z.boolean().optional(),
});

type Params = { params: Promise<{ id: string }> };

export const PATCH = withAuth(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const body = await parseBody(req, patchSchema);
  if (!body.ok) return body.response;

  let conversationBeforeReactivate: Awaited<ReturnType<typeof getConversation>> = null;
  const requestsAiActivation = body.data.reactivate || body.data.aiEnabled === true;
  if (requestsAiActivation) {
    const row = await getConversation(session.organizationId, id);
    if (!row) return apiError(404, "not_found", "Conversación no encontrada");
    if (row.contact.isGroup) return apiError(409, "ai_excluded", "Los grupos se atienden manualmente.");
    if (row.contact.isSystem || row.contact.isReseller || row.contact.excludeFromGoogleSync || row.contact.aiPaused) {
      return apiError(409, "ai_excluded", "Este contacto está excluido de respuestas automáticas. Revisa su ficha antes de activar la IA.");
    }
    if (isWhatsappWebAutomationPaused(row.conversation.whatsappWebAccountId)) {
      return apiError(409, "line_paused", whatsappAutomationPauseMessage(row.conversation.whatsappWebAccountId));
    }
    conversationBeforeReactivate = row;
  }
  if (body.data.resumePending && !body.data.reactivate) return apiError(422, "invalid_body", "Retomar pendientes requiere activar la IA explícitamente.");
  if (body.data.resumePending && (await getAwaySettings(session.organizationId)).enabled) return apiError(409, "away", "Vuelve a disponible antes de retomar este chat.");

  const updated = await updateConversation(session.organizationId, id, body.data);
  if (!updated) return apiError(404, "not_found", "Conversación no encontrada");
  if (body.data.reactivate || body.data.aiEnabled !== undefined || body.data.handoff) await auditAutomation(session.organizationId,
    body.data.handoff ? "support" : body.data.reactivate || body.data.aiEnabled ? "resumed" : "paused", id, session.userId);

  const row = await getConversation(session.organizationId, id);
  if (row) {
    const dto = serializeConversation(
      row.conversation,
      row.contact,
      null,
      null,
      row.anuncio,
      row.whatsappAccount,
      row.tags
    );
    publish(session.organizationId, {
      type: "conversation.updated",
      data: { conversation: dto },
    });
    let reactivation: { status: "queued" | "no_pending" | "agent_disabled" | "brain_unavailable" | "outside_allowlist" | "away" | "queue_failed"; pendingMessages: number } | undefined;
    const wasPaused = conversationBeforeReactivate &&
      (!conversationBeforeReactivate.conversation.aiEnabled || conversationBeforeReactivate.conversation.handoffAt !== null);
    const explicitResume = body.data.reactivate ||
      (body.data.aiEnabled === true && conversationBeforeReactivate?.conversation.handoffAt === null);
    if (explicitResume && (wasPaused || body.data.resumePending) && conversationBeforeReactivate) {
      // El turno se delimita por el último saliente: así solo vuelve al agente
      // la ráfaga entrante que quedó sin respuesta, no saludos/precios ya atendidos.
      try {
        const recent = body.data.resumePending ? await getDb().select({ id: schema.message.id, direction: schema.message.direction, text: schema.message.text, ai: schema.message.aiGenerated, status: schema.message.status })
          .from(schema.message).where(and(eq(schema.message.organizationId, session.organizationId), eq(schema.message.conversationId, id)))
          .orderBy(desc(schema.message.createdAt), desc(schema.message.id)).limit(100) : [];
        const answeredIndex = recent.findIndex((m) => m.direction === "out" && m.status !== "failed" && !(m.ai && m.text === AWAY_MESSAGE));
        const pending = body.data.resumePending ? recent.slice(0, answeredIndex < 0 ? undefined : answeredIndex).filter((m) => m.direction === "in").reverse()
          : await rafagaDe(session.organizationId, id);
        reactivation = { status: "no_pending", pendingMessages: pending.length };
        if (pending.length) {
          const [profile] = await getDb()
            .select({ enabled: schema.agentProfile.enabled })
            .from(schema.agentProfile)
            .where(eq(schema.agentProfile.organizationId, session.organizationId))
            .limit(1);
          if (!profile?.enabled) {
            reactivation.status = "agent_disabled";
          } else if (!leerConfigDespacho().active) {
            reactivation.status = "brain_unavailable";
          } else if (await awayBlocksCommercial(session.organizationId, row.conversation.lastInboundAt, row.conversation.aiResumedAt)) {
            reactivation.status = "away";
          } else if (!destinoPermitidoParaAutoRespuesta({
            channel: conversationBeforeReactivate.conversation.channel,
            phone: conversationBeforeReactivate.contact.phone,
            waIdentity: conversationBeforeReactivate.contact.waIdentity,
            isGroup: conversationBeforeReactivate.contact.isGroup,
          })) {
            reactivation.status = "outside_allowlist";
          } else {
            const { notBefore } = await encolarDespacho({
              organizationId: session.organizationId,
              conversationId: id,
              messageIds: pending.map((message) => message.id),
              replay: true,
              inmediato: true,
            });
            iniciarWorker();
            programarTanda(notBefore);
            reactivation.status = "queued";
            await auditAutomation(session.organizationId, "queued", id, session.userId);
          }
        }
      } catch {
        console.error("[despacho] no se pudo poner en cola el turno pendiente al reactivar IA");
        reactivation = { status: "queue_failed", pendingMessages: 0 };
      }
    }
    return Response.json({ conversation: dto, ...(reactivation ? { reactivation } : {}) });
  }
  return Response.json({ conversation: null });
});

const FECHA_DE_CITA = new Intl.DateTimeFormat("es-MX", { dateStyle: "long" });

/**
 * 026 — Elimina la conversación y le pide al cerebro que la olvide.
 *
 * `?contacto=1` se lleva además a la persona: contacto, lead y citas pasadas.
 * Es irreversible en los dos casos, y por eso exige rol de configuración
 * (propietario o administrador) y no solo operar la bandeja.
 */
export const DELETE = withAuth(async (session, req: Request, ctx: Params) => {
  if (!canConfigure(session.role)) {
    return apiError(
      403,
      "forbidden",
      "Solo quien administra el negocio puede eliminar conversaciones"
    );
  }
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const alcance = url.searchParams.get("contacto") === "1" ? "contacto" : "hilo";
  const removeFromWhatsapp = url.searchParams.get("whatsapp") === "1";
  const original = removeFromWhatsapp
    ? await getConversation(session.organizationId, id)
    : null;

  const resultado = await eliminarConversacion(session.organizationId, id, alcance);
  if (!resultado.ok) {
    if (resultado.motivo === "cita_pendiente") {
      return apiError(
        409,
        "cita_pendiente",
        `Tiene una cita agendada para el ${FECHA_DE_CITA.format(resultado.cuando)}. Cancélala en Citas antes de eliminar.`
      );
    }
    return apiError(404, "not_found", "Conversación no encontrada");
  }

  // Irreversible y sin papelera: que al menos quede quién y cuándo. Solo ids.
  console.info(
    `[bandeja] ${session.userId} eliminó ${id} (${alcance}) en ${session.organizationId}`
  );

  // El aviso va DESPUÉS del borrado y no lo condiciona: lo que se pidió ya
  // pasó, y un cerebro caído no puede dejar la conversación en la bandeja.
  let agente: ResultadoOlvido = "no_aplica";
  const deletedAt = new Date();
  for (const conversacion of resultado.conversaciones) {
    const aviso = await avisarOlvido(
      construirEventoOlvido({
        eventId: newId("olvido"),
        organization: resultado.organization,
        conversation: conversacion,
        contact: resultado.contact,
        deletedAt,
      })
    );
    if (aviso === "sin_confirmar" || agente === "no_aplica") agente = aviso;
  }

  let whatsappWarning: string | undefined;
  if (removeFromWhatsapp && original?.conversation.whatsappWebAccountId) {
    try {
      await performWhatsappWebChatAction({
        organizationId: session.organizationId,
        accountId: original.conversation.whatsappWebAccountId,
        identity: original.contact.waIdentity,
        phone: original.contact.phone,
        name: original.contact.name,
        isGroup: original.contact.isGroup,
        action: "delete",
      });
    } catch (error) {
      // The CRM deletion is already committed; surface a partial remote failure
      // instead of pretending the WhatsApp Web operation also succeeded.
      whatsappWarning = error instanceof Error ? error.message : "WhatsApp Web no confirmó la eliminación";
    }
  }

  for (const conversacion of resultado.conversaciones) {
    publish(session.organizationId, {
      type: "conversation.deleted",
      data: {
        conversationId: conversacion.id,
        contactId: resultado.contact.id,
        contactDeleted: alcance === "contacto",
      },
    });
  }
  return Response.json({ ok: true, alcance, agente, ...(whatsappWarning ? { whatsappWarning } : {}) });
});
