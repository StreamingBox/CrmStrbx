import { z } from "zod";
import QRCode from "qrcode";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import {
  WHATSAPP_RUST_PILOT_ACCOUNT_ID,
  WHATSAPP_RUST_PILOT_PHONE,
  getOrCreateWhatsappRustPilotAccount,
} from "@/server/whatsapp-web/accounts";
import {
  callWhatsappRust,
  getWhatsappRustSnapshot,
  WhatsappRustError,
  whatsappRustConfigured,
} from "@/server/whatsapp-rust/client";

export const dynamic = "force-dynamic";

const emptyBody = z.object({}).strict();

async function responseFor(organizationId: string, canControl: boolean) {
  try {
    if (!whatsappRustConfigured()) throw new WhatsappRustError("El servicio de la línea no está configurado en el servidor.");
    const status = await getWhatsappRustSnapshot();
    const qrDataUrl = canControl && status.qr
      ? await QRCode.toDataURL(status.qr, { margin: 2, width: 320 })
      : null;
    return Response.json({
      enabled: true,
      canControl,
      account: { id: WHATSAPP_RUST_PILOT_ACCOUNT_ID, label: "WhatsApp sin Chromium · Piloto", phone: WHATSAPP_RUST_PILOT_PHONE },
      state: status.state,
      qrDataUrl,
      error: status.error,
    });
  } catch (error) {
    return Response.json({
      enabled: false,
      canControl,
      account: { id: WHATSAPP_RUST_PILOT_ACCOUNT_ID, label: "WhatsApp sin Chromium · Piloto", phone: WHATSAPP_RUST_PILOT_PHONE },
      state: "disconnected",
      qrDataUrl: null,
      error: error instanceof WhatsappRustError
        ? error.message
        : "No se pudo consultar el estado del conector.",
    });
  }
}

export const GET = withAuth(async (session) => responseFor(session.organizationId, canConfigure(session.role)));

export const POST = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo el administrador puede conectar esta línea.");
  }
  const body = await parseBody(req, emptyBody);
  if (!body.ok) return body.response;
  if (!whatsappRustConfigured()) {
    return apiError(409, "connector_disabled", "El conector todavía no está habilitado en el servidor.");
  }
  await getOrCreateWhatsappRustPilotAccount(session.organizationId);
  try {
    await callWhatsappRust("/connect", "POST");
    return responseFor(session.organizationId, true);
  } catch (error) {
    return apiError(
      503,
      "connector_unavailable",
      error instanceof WhatsappRustError ? error.message : "No se pudo iniciar la línea."
    );
  }
});

export const DELETE = withAuth(async (session) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo el administrador puede desconectar esta línea.");
  }
  if (!whatsappRustConfigured()) {
    return apiError(409, "connector_disabled", "El conector no está habilitado en el servidor.");
  }
  try {
    await callWhatsappRust("/stop", "POST");
    return responseFor(session.organizationId, true);
  } catch (error) {
    return apiError(
      503,
      "connector_unavailable",
      error instanceof WhatsappRustError ? error.message : "No se pudo detener la línea."
    );
  }
});
