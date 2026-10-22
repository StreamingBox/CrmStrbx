import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";

export async function listWhatsappWebAccounts(organizationId: string) {
  return getDb()
    .select()
    .from(schema.whatsappWebAccount)
    .where(eq(schema.whatsappWebAccount.organizationId, organizationId))
    .orderBy(schema.whatsappWebAccount.createdAt, schema.whatsappWebAccount.id);
}

export async function getWhatsappWebAccount(
  organizationId: string,
  accountId: string
) {
  const rows = await getDb()
    .select()
    .from(schema.whatsappWebAccount)
    .where(
      and(
        eq(schema.whatsappWebAccount.organizationId, organizationId),
        eq(schema.whatsappWebAccount.id, accountId)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function createWhatsappWebAccount(organizationId: string) {
  const accounts = await listWhatsappWebAccounts(organizationId);
  const account = {
    id: newId("whatsappWebAccount"),
    organizationId,
    label: `WhatsApp ${accounts.length + 1}`,
    phone: null,
    autoConnect: true,
  };
  await getDb().insert(schema.whatsappWebAccount).values(account);
  return account;
}

export async function setWhatsappWebAccountAutoConnect(
  organizationId: string,
  accountId: string,
  autoConnect: boolean
) {
  const db = getDb();
  await db
    .update(schema.whatsappWebAccount)
    .set({ autoConnect, updatedAt: new Date() })
    .where(
      and(
        eq(schema.whatsappWebAccount.organizationId, organizationId),
        eq(schema.whatsappWebAccount.id, accountId)
      )
    );
  const rows = await db
    .select()
    .from(schema.whatsappWebAccount)
    .where(
      and(
        eq(schema.whatsappWebAccount.organizationId, organizationId),
        eq(schema.whatsappWebAccount.id, accountId)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function saveWhatsappWebAccountIdentity(
  accountId: string,
  phone: string | null
) {
  await getDb()
    .update(schema.whatsappWebAccount)
    .set({ phone, updatedAt: new Date() })
    .where(eq(schema.whatsappWebAccount.id, accountId));
}
