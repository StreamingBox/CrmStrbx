import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getConversationLearningDashboard, analizarDiaAnterior } from "@/server/conversation-learning/service";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo un propietario o administrador puede revisar el aprendizaje del agente");
  return Response.json(await getConversationLearningDashboard(session.organizationId));
});

const PostSchema = z.object({ retryFailed: z.boolean().optional().default(false) });

export const POST = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo un propietario o administrador puede iniciar el análisis");
  const body = await parseBody(req, PostSchema);
  if (!body.ok) return body.response;
  const result = await analizarDiaAnterior(session.organizationId, body.data);
  return Response.json(result, { status: result.run.status === "running" ? 202 : 200 });
});
