import { apiError, withAuth } from "@/lib/api";
import { listConversations } from "@/server/inbox/queries";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, req: Request) => {
  // Un segundo de solapamiento cubre columnas DATETIME sin milisegundos y
  // escrituras que terminen mientras se lee. El cursor lo fija el servidor.
  const syncedAt = new Date(Date.now() - 1_000).toISOString();
  const url = new URL(req.url);
  const sinceParam = url.searchParams.get("since");
  const since = sinceParam ? new Date(sinceParam) : undefined;
  const idsParam = url.searchParams.get("ids");
  const ids = idsParam ? [...new Set(idsParam.split(","))] : undefined;
  if (ids && (ids.length > 100 || ids.some((id) => !/^[\w-]{1,64}$/.test(id)))) {
    return apiError(422, "invalid_query", "Identificadores de conversación inválidos");
  }
  const conversations = await listConversations(
    session.organizationId,
    since && !Number.isNaN(since.getTime()) ? since : undefined,
    ids
  );
  return Response.json({ conversations, syncedAt });
});
