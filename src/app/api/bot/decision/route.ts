import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { auditAutomation, automationToken } from "@/server/dispatch/audit";
const input = z.object({ conversationId: z.string().min(1).max(191), action: z.enum(["policy_silent", "policy_reply", "policy_handoff", "stock_unconfirmed"]), contextToken: z.string().max(120).optional() }).strict();
export async function POST(request: Request) {
  const denied = requireBotKey(request); if (denied) return denied;
  const org = await resolveInstanceOrg(); if (!org) return apiError(409, "no_org", "Sin organización");
  const body = await parseBody(request, input); if (!body.ok) return body.response;
  const token = await automationToken(org, body.data.conversationId);
  if (!token) return apiError(404, "not_found", "Conversación no encontrada");
  if (body.data.contextToken && body.data.contextToken !== token) return apiError(409, "reply_superseded", "El turno cambió");
  await auditAutomation(org, body.data.action, body.data.conversationId);
  return Response.json({ ok: true });
}
