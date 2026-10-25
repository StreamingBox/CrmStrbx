import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { usesWhatsappWeb } from "@/server/whatsapp/transport";
import { resumeWhatsappForNavigation } from "./auto-resume";

/** Enumera organizaciones; la reanudación consulta sus cuentas con aislamiento. */
export async function restoreWhatsappAfterRestart(): Promise<void> {
  if (!usesWhatsappWeb()) return;
  const organizations = await getDb().selectDistinct({ organizationId: schema.whatsappWebAccount.organizationId })
    .from(schema.whatsappWebAccount).where(eq(schema.whatsappWebAccount.autoConnect, true));
  const results = await Promise.allSettled(organizations.map(({ organizationId }) => resumeWhatsappForNavigation(organizationId)));
  for (const result of results) {
    if (result.status === "rejected") console.error("[whatsapp-web] no se pudo reanudar una organización al arrancar");
  }
  console.info(`[boot] reanudación de WhatsApp revisada para ${organizations.length} organización(es)`);
}

/** No bloquea el arranque HTTP ni necesita una pestaña autenticada abierta. */
export function resumeWhatsappOnBoot(): void {
  if (!usesWhatsappWeb()) return;
  void restoreWhatsappAfterRestart().catch(() => {
    console.error("[whatsapp-web] no se pudieron consultar las sesiones al arrancar; se reintentará");
    const retry = setTimeout(resumeWhatsappOnBoot, 15_000);
    retry.unref?.();
  });
}
