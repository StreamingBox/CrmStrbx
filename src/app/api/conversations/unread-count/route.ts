import { withAuth } from "@/lib/api";
import { getUnreadCount } from "@/server/inbox/unread";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) =>
  Response.json({ unreadCount: await getUnreadCount(session.organizationId) })
);
