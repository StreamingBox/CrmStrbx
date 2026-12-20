import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getConversationLearningDashboard, analizarDiaAnterior } from "@/server/conversation-learning/service";

export const dynamic = "force-dynamic";

const HistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.enum(["5", "10", "20"]).default("10").transform(Number),
  search: z.string().trim().max(100).default(""),
});

export const GET = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo un propietario o administrador puede revisar el aprendizaje del agente");
  const query = HistoryQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!query.success) return apiError(422, "invalid_query", "La búsqueda o paginación del historial no es válida");
  return Response.json(await getConversationLearningDashboard(session.organizationId, query.data));
});

const PostSchema = z.object({ retryFailed: z.boolean().optional().default(false) });

export const POST = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo un propietario o administrador puede iniciar el análisis");
  const body = await parseBody(req, PostSchema);
  if (!body.ok) return body.response;
  const result = await analizarDiaAnterior(session.organizationId, body.data);
  return Response.json(result, { status: result.run.status === "running" ? 202 : 200 });
});
