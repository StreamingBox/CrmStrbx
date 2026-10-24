import { asc, eq, isNull } from "drizzle-orm";
import { withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { googleContactsCsv } from "@/server/contacts-google-export";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, req: Request) => {
  const includeArchived =
    new URL(req.url).searchParams.get("archived") === "true";
  const db = getDb();
  const contacts = await db
    .select({
      name: schema.contact.name,
      phone: schema.contact.phone,
      waIdentity: schema.contact.waIdentity,
      channel: schema.contact.channel,
      notes: schema.contact.notes,
      clientNumber: schema.contact.clientNumber,
      isReseller: schema.contact.isReseller,
      resellerNumber: schema.contact.resellerNumber,
      isGroup: schema.contact.isGroup,
    })
    .from(schema.contact)
    .where(
      scoped(
        schema.contact.organizationId,
        session.organizationId,
        eq(schema.contact.isGroup, false),
        eq(schema.contact.excludeFromGoogleSync, false),
        includeArchived ? undefined : isNull(schema.contact.archivedAt)
      )
    )
    .orderBy(asc(schema.contact.name), asc(schema.contact.createdAt));

  const date = new Date().toISOString().slice(0, 10);
  const csv = `\uFEFF${googleContactsCsv(contacts)}`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="contactos-google-${date}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Exported-Contacts": String(contacts.length),
    },
  });
});
