import { apiError, parseBody, withAuth } from "@/lib/api";
import { z } from "zod";
import { markPendingAttention, pendingAttention, pendingAttentionSnapshot } from "@/server/inbox/pending-attention";
export const dynamic = "force-dynamic";
const markBody = z.discriminatedUnion("scope", [
  z.object({ scope: z.enum(["selected", "snapshot"]), items: z.array(z.object({
    conversationId: z.string().min(1).max(191), latestInboundMessageId: z.string().min(1).max(191),
  })).min(1).max(5000) }),
]);
export const GET = withAuth(async (session, request: Request) => {
  const afterAway = new URL(request.url).searchParams.get("afterAway") === "1";
  if (new URL(request.url).searchParams.get("snapshot") === "1") {
    return Response.json(await pendingAttentionSnapshot(session.organizationId, afterAway), { headers: { "Cache-Control": "no-store" } });
  }
  const value = new URL(request.url).searchParams.get("page") ?? "1";
  if (!/^[1-9]\d{0,4}$/.test(value)) return apiError(422, "invalid_query", "Página inválida");
  return Response.json(await pendingAttention(session.organizationId, Number(value), afterAway), { headers: { "Cache-Control": "no-store" } });
});

export const POST = withAuth(async (session, request: Request) => {
  const body = await parseBody(request, markBody);
  if (!body.ok) return body.response;
  const marked = await markPendingAttention(session.organizationId, body.data.items);
  return Response.json({ marked }, { headers: { "Cache-Control": "no-store" } });
});
