import { apiError, withAuth } from "@/lib/api";
import { searchMessages } from "@/server/inbox/queries";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, req: Request) => {
  const query = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < 2) return Response.json({ results: [], hasMore: false });
  if (query.length > 120) return apiError(422, "invalid_query", "La búsqueda no puede superar 120 caracteres");

  const result = await searchMessages(session.organizationId, query);
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
});
