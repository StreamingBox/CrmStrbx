import { apiError, withAuth } from "@/lib/api";
import { inboxDateBounds, INBOX_DATE_TIMEZONE } from "@/lib/inbox-date-filter";
import { inboundConversationIdsOnDate } from "@/server/inbox/date-filter";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, req: Request) => {
  const date = new URL(req.url).searchParams.get("date") ?? "";
  if (!inboxDateBounds(date)) return apiError(422, "invalid_date", "Elige una fecha válida en formato AAAA-MM-DD");
  const conversationIds = await inboundConversationIdsOnDate(session.organizationId, date);
  return Response.json({ date, timezone: INBOX_DATE_TIMEZONE, conversationIds }, { headers: { "Cache-Control": "no-store" } });
});
