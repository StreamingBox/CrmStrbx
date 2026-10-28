import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { reviewConversationLearningRule } from "@/server/conversation-learning/service";

export const dynamic = "force-dynamic";

const DecisionSchema = z.object({ decision: z.enum(["approved", "rejected"]) });
type Context = { params: Promise<{ ruleId: string }> };

export const PATCH = withAuth(async (session, req: Request, context: Context) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo un propietario o administrador puede aprobar reglas");
  const body = await parseBody(req, DecisionSchema);
  if (!body.ok) return body.response;
  const { ruleId } = await context.params;
  const updated = await reviewConversationLearningRule(
    session.organizationId,
    session.userId,
    ruleId,
    body.data.decision,
  );
  if (!updated) return apiError(409, "rule_unavailable", "La propuesta ya fue revisada, duplica una regla activa o su respuesta rápida ya no existe");
  return Response.json({ ok: true, decision: body.data.decision });
});
