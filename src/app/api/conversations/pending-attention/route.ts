import { apiError, withAuth } from "@/lib/api";
import { pendingAttention } from "@/server/inbox/pending-attention";
export const dynamic = "force-dynamic";
export const GET = withAuth(async (session, request: Request) => {
  const value = new URL(request.url).searchParams.get("page") ?? "1";
  if (!/^[1-9]\d{0,4}$/.test(value)) return apiError(422, "invalid_query", "Página inválida");
  return Response.json(await pendingAttention(session.organizationId, Number(value)), { headers: { "Cache-Control": "no-store" } });
});
