import { asc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { textFits } from "@/server/channels/capabilities";

export function marketplaceGreetingEnabled(): boolean {
  return process.env.MARKETPLACE_GREETING === "on";
}

export async function marketplaceGreetingText(organizationId: string, savedGreeting?: string | null): Promise<string | null> {
  const db = getDb();
  let greeting = savedGreeting;
  if (greeting === undefined) {
    const [profile] = await db.select({ greeting: schema.agentProfile.greeting }).from(schema.agentProfile)
      .where(scoped(schema.agentProfile.organizationId, organizationId)).limit(1);
    greeting = profile?.greeting;
  }
  if (!greeting?.trim()) {
    const [reply] = await db.select({ body: schema.quickReply.body }).from(schema.quickReply)
      .where(scoped(schema.quickReply.organizationId, organizationId,
        inArray(sql`lower(${schema.quickReply.shortcut})`, ["saludo", "/saludo"])))
      .orderBy(asc(schema.quickReply.createdAt)).limit(1);
    greeting = reply?.body;
  }
  const text = greeting?.trim();
  return text && textFits("whatsapp", text) ? text : null;
}

export async function marketplaceGreetingStatus(organizationId: string, savedGreeting?: string | null) {
  if (!marketplaceGreetingEnabled()) return { enabled: false, text: null, needsReview: 0 };
  const [text, [row]] = await Promise.all([
    marketplaceGreetingText(organizationId, savedGreeting),
    getDb().select({ count: sql<number>`count(*)` }).from(schema.marketplaceGreeting)
      .where(scoped(schema.marketplaceGreeting.organizationId, organizationId, eq(schema.marketplaceGreeting.status, "needs_review"))),
  ]);
  return { enabled: true, text, needsReview: Number(row?.count ?? 0) };
}
