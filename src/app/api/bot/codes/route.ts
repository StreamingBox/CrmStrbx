import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { deliverNetflixCode } from "@/server/streaming-box-codes/delivery";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  conversationId: z.string().min(1).max(191),
  platform: z.literal("netflix"),
  dispatchId: z.string().min(1).max(128).optional(),
}).strict();

export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  return deliverNetflixCode(organizationId, body.data.conversationId, undefined, body.data.dispatchId);
}
