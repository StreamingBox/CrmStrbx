import { apiError, withAuth } from "@/lib/api";
import { searchMessages } from "@/server/inbox/queries";
import { inboxDateBounds } from "@/lib/inbox-date-filter";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, req: Request) => {
  const params = new URL(req.url).searchParams;
  const query = params.get("q")?.trim() ?? "";
  const receivedOn = params.get("receivedOn") ?? undefined;
  const hiddenOnly = params.get("hidden") === "1";
  if (receivedOn !== undefined && !inboxDateBounds(receivedOn)) return apiError(422, "invalid_date", "Elige una fecha válida en formato AAAA-MM-DD");
  if (query.length < 2) return Response.json({ results: [], hasMore: false });
  if (query.length > 120) return apiError(422, "invalid_query", "La búsqueda no puede superar 120 caracteres");

  const result = await searchMessages(session.organizationId, query, 40, receivedOn, hiddenOnly);
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
});
