import { apiError, withAuth } from "@/lib/api";
import { PeriodError, periodFromRequest } from "@/server/analytics/period";
import { remindersBlock } from "@/server/analytics/reminders";

export const dynamic = "force-dynamic";

/** Respuestas y renovaciones asociadas a los recordatorios enviados. */
export const GET = withAuth(async (session, req: Request) => {
  try {
    const period = await periodFromRequest(session.organizationId, new URL(req.url));
    return Response.json(await remindersBlock(session.organizationId, period));
  } catch (err) {
    if (err instanceof PeriodError) {
      return apiError(422, "invalid_period", err.message);
    }
    throw err;
  }
});
