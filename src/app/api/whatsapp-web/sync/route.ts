import { apiError, withAuth } from "@/lib/api";
import {
  startWhatsappWebSync,
  whatsappWebEnabled,
  whatsappWebSyncStatus,
} from "@/server/whatsapp-web/client";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  return Response.json({ sync: whatsappWebSyncStatus(session.organizationId) });
});

export const POST = withAuth(async (session) => {
  if (!whatsappWebEnabled()) {
    return apiError(
      409,
      "whatsapp_web_disabled",
      "La sincronización manual requiere una sesión de WhatsApp Web conectada por QR."
    );
  }

  const sync = startWhatsappWebSync(session.organizationId);
  if (!sync) {
    return apiError(
      409,
      "whatsapp_web_not_ready",
      "No hay una sesión QR de WhatsApp conectada. Revisa Ajustes → WhatsApp."
    );
  }
  return Response.json({ sync }, { status: 202 });
});
