import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";

export const WHATSAPP_RUST_PILOT_ACCOUNT_ID = "waweb_rust_pilot";
export const WHATSAPP_RUST_PILOT_PHONE = "573247760836";

export async function listWhatsappWebAccounts(organizationId: string) {
  return getDb()
    .select()
    .from(schema.whatsappWebAccount)
    .where(eq(schema.whatsappWebAccount.organizationId, organizationId))
    .orderBy(schema.whatsappWebAccount.createdAt, schema.whatsappWebAccount.id);
}

/** Crea una sola fila estable para la línea experimental, sin arrancar sesión. */
export async function getOrCreateWhatsappRustPilotAccount(organizationId: string) {
  const db = getDb();
  await db.insert(schema.whatsappWebAccount).ignore().values({
    id: WHATSAPP_RUST_PILOT_ACCOUNT_ID,
    organizationId,
    label: "WhatsApp sin Chromium · Piloto",
    phone: WHATSAPP_RUST_PILOT_PHONE,
    connector: "rust",
    autoConnect: false,
  });
  const rows = await db.select().from(schema.whatsappWebAccount).where(scoped(
    schema.whatsappWebAccount.organizationId,
    organizationId,
    eq(schema.whatsappWebAccount.id, WHATSAPP_RUST_PILOT_ACCOUNT_ID),
    eq(schema.whatsappWebAccount.connector, "rust")
  )).limit(1);
  const account = rows[0];
  if (!account || account.phone !== WHATSAPP_RUST_PILOT_PHONE) {
    throw new Error("La cuenta del piloto WhatsApp no coincide con la línea autorizada");
  }
  return account;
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
