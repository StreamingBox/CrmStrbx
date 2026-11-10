/** Configuración aprobada por el propietario. Vista previa salvo --apply. */
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, getSql, schema } from "../src/lib/db";
import { newId } from "../src/lib/db/ids";
async function main() {
  const db = getDb();
  const owners = await db.select({ organizationId: schema.member.organizationId }).from(schema.member)
    .innerJoin(schema.user, eq(schema.user.id, schema.member.userId))
    .where(and(eq(schema.user.email, "cuentastrbx@gmail.com"), eq(schema.member.role, "owner")));
  if (owners.length !== 1) throw new Error("No se pudo resolver una única organización del propietario");
  const organizationId = owners[0]!.organizationId;
  const systemSenders = (process.env.WHATSAPP_WEB_SYSTEM_SENDERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!process.argv.includes("--apply")) { console.log(JSON.stringify({ preview: true, spotifyCop: 10000, days: 30, systemSources: systemSenders.length })); return; }
  await db.transaction(async (tx) => {
    await tx.insert(schema.commercialPlatform).values({ id: newId("commercialPlatform"), organizationId, name: "Spotify", shortcut: "spotify", aliases: ["spotify", "spoty"], priceCop: 10000, durationDays: 30, enabled: true })
      .onDuplicateKeyUpdate({ set: { priceCop: 10000, durationDays: 30, enabled: true, updatedAt: new Date() } });
    await tx.insert(schema.quickReply).values({ id: newId("quickReply"), organizationId, shortcut: "spotify", body: "Spotify tiene un valor de $10.000 por 30 días." })
      .onDuplicateKeyUpdate({ set: { body: "Spotify tiene un valor de $10.000 por 30 días.", updatedAt: new Date() } });
    for (const [shortcut, body] of [
      ["confianza", "El proceso es: realizas el pago, compartes el comprobante por este chat y, una vez validado, te entregamos los datos de acceso. Si tienes alguna duda antes de pagar, la revisamos aquí."],
      ["disponibilidad", "Para {plataforma} necesitamos revisar la disponibilidad y la tarifa. Te atenderemos personalmente."],
    ]) await tx.insert(schema.quickReply).ignore().values({ id: newId("quickReply"), organizationId, shortcut: shortcut!, body: body! });
    if (systemSenders.length) {
      const contacts = await tx.select({ id: schema.contact.id }).from(schema.contact)
        .where(and(eq(schema.contact.organizationId, organizationId), inArray(schema.contact.waIdentity, systemSenders)));
      if (contacts.length) {
        await tx.update(schema.contact).set({ isSystem: true, aiPaused: true, excludeFromGoogleSync: true, updatedAt: new Date() })
          .where(and(eq(schema.contact.organizationId, organizationId), inArray(schema.contact.id, contacts.map((c) => c.id))));
        await tx.update(schema.conversation).set({ aiEnabled: false, unreadCount: 0, aiControlVersion: sql`${schema.conversation.aiControlVersion}+1` })
          .where(and(eq(schema.conversation.organizationId, organizationId), inArray(schema.conversation.contactId, contacts.map((c) => c.id))));
      }
    }
  });
  console.log(JSON.stringify({ applied: true, spotifyCop: 10000, days: 30, templates: ["spotify", "confianza", "disponibilidad"], systemSources: systemSenders.length }));
}
main().catch(() => { console.error("No se pudo completar la configuración aprobada"); process.exitCode = 1; }).finally(() => getSql().end());
