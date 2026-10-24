import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { registerAndroidPushDevice } from "@/server/notifications/push";

export const dynamic = "force-dynamic";

const registrationSchema = z.object({
  token: z.string().min(80).max(4096).regex(/^[\x21-\x7E]+$/),
}).strict();

export const POST = withAuth(async (session, req: Request) => {
  if (process.env.ANDROID_PUSH !== "on") {
    return apiError(404, "feature_disabled", "Las notificaciones de Android aún no están configuradas");
  }
  const body = await parseBody(req, registrationSchema);
  if (!body.ok) return body.response;

  await registerAndroidPushDevice({
    organizationId: session.organizationId,
    userId: session.userId,
    token: body.data.token,
  });
  return new Response(null, { status: 204 });
});
