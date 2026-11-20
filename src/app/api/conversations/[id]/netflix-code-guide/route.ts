import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { sendNetflixCodeGuide } from "@/server/streaming-box-codes/delivery";

export const POST = withAuth(async (session, request: Request, ctx: { params: Promise<{ id: string }> }) => {
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo administración puede autorizar códigos automáticos.");
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return apiError(415, "invalid_content_type", "La solicitud debe usar JSON.");
  }
  const { id } = await ctx.params;
  return sendNetflixCodeGuide(session.organizationId, id, session.userId);
});
