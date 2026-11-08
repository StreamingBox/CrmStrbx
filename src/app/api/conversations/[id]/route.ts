import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { newId } from "@/lib/db/ids";
import { construirEventoOlvido } from "@/server/brains/contract";
import { avisarOlvido, type ResultadoOlvido } from "@/server/brains/deliver";
import { publish } from "@/server/events/bus";
import { eliminarConversacion } from "@/server/inbox/eliminar";
import { serializeConversation, getConversation, updateConversation } from "@/server/inbox/queries";
import { performWhatsappWebChatAction } from "@/server/whatsapp-web/client";
import { isWhatsappWebAutomationPaused, whatsappAutomationPauseMessage } from "@/server/whatsapp-web/suspension";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  aiEnabled: z.boolean().optional(),
  reactivate: z.boolean().optional(),
  handoff: z.boolean().optional(),
  markRead: z.boolean().optional(),
  markUnread: z.boolean().optional(),
});

type Params = { params: Promise<{ id: string }> };

export const PATCH = withAuth(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const body = await parseBody(req, patchSchema);
  if (!body.ok) return body.response;

  if (body.data.reactivate) {
    const row = await getConversation(session.organizationId, id);
    if (!row) return apiError(404, "not_found", "Conversación no encontrada");
    if (row.contact.isGroup) return apiError(409, "ai_excluded", "Los grupos se atienden manualmente.");
    if (row.contact.isReseller || row.contact.excludeFromGoogleSync || row.contact.aiPaused) {
      return apiError(409, "ai_excluded", "Este contacto está excluido de respuestas automáticas. Revisa su ficha antes de activar la IA.");
    }
    if (isWhatsappWebAutomationPaused(row.conversation.whatsappWebAccountId)) {
      return apiError(409, "line_paused", whatsappAutomationPauseMessage(row.conversation.whatsappWebAccountId));
    }
  }

  const updated = await updateConversation(session.organizationId, id, body.data);
  if (!updated) return apiError(404, "not_found", "Conversación no encontrada");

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
    return Response.json({ conversation: dto });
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
