import { z } from "zod";
import { getWhatsappRustSnapshot, whatsappRustAccountConfigured } from "@/server/whatsapp-rust/client";
import { isWhatsappWebAccountSuspended, isWhatsappWebManualOnly, whatsappSuspensionMessage } from "@/server/whatsapp-web/suspension";
import { apiError, parseBody, withAuth } from "@/lib/api";
import {
  createWhatsappWebAccount,
  getWhatsappWebAccount,
  listWhatsappWebAccounts,
  setWhatsappWebAccountAutoConnect,
} from "@/server/whatsapp-web/accounts";
import {
  startWhatsappWeb,
  stopWhatsappWeb,
  whatsappWebEnabled,
  whatsappWebSnapshot,
} from "@/server/whatsapp-web/client";

export const dynamic = "force-dynamic";

const accountBody = z.object({ accountId: z.string().min(1).optional() });

export const GET = withAuth(async (session) => {
  const records = await listWhatsappWebAccounts(session.organizationId);
  const accounts = [];
  for (const record of records) {

    if (record.connector === "rust") {
      const config = whatsappRustAccountConfigured(record.id, record.phone);
      const status = config ? await getWhatsappRustSnapshot(record.id).catch(() => null) : null;
      accounts.push({
        id: record.id, label: record.label, autoConnect: record.autoConnect, connector: "rust",
        enabled: config, state: status?.state ?? "disconnected",
        qrDataUrl: null, phone: status?.phone ?? record.phone, name: null,
        error: status?.error ?? (status ? null : "No se pudo consultar el servicio de esta línea."),
      });
      continue;
    }
    let connection = whatsappWebSnapshot(record.id, record.phone);
    // Cada fila recuerda su preferencia; una cuenta desconectada a mano nunca
    // se reinicia al consultar la pantalla.
    if (
      whatsappWebEnabled() &&
      record.autoConnect &&
      !isWhatsappWebManualOnly(record.id, record.phone) &&
      connection.state === "disconnected" &&
      !connection.error
    ) {
      try {
        connection = await startWhatsappWeb(session.organizationId, record.id);
      } catch (error) {
        connection = { ...connection, error: error instanceof Error ? error.message : String(error) };
      }
    }
    accounts.push({
      ...connection,
      phone: connection.phone ?? record.phone,
      label: record.label,
      autoConnect: record.autoConnect,
    });
  }
  return Response.json({ accounts });
});

export const POST = withAuth(async (session, req: Request) => {
  const body = await parseBody(req, accountBody);
  if (!body.ok) return body.response;

  const existing = body.data.accountId
    ? await getWhatsappWebAccount(session.organizationId, body.data.accountId)
    : null;
  if (existing?.connector === "rust") {
    return apiError(409, "wrong_connector", "Esta línea se administra desde el panel sin Chromium.");
  }
  if (body.data.accountId && !existing) {
    return apiError(404, "not_found", "No se encontró esa cuenta de WhatsApp");
  }
  const accountId = existing?.id ?? (await createWhatsappWebAccount(session.organizationId)).id;
  const account = await getWhatsappWebAccount(session.organizationId, accountId);
  if (!account) return apiError(500, "whatsapp_account_error", "No se pudo guardar la cuenta");
  if (isWhatsappWebAccountSuspended(account.id, account.phone)) {
    return apiError(409, "whatsapp_web_unavailable", whatsappSuspensionMessage());
  }
  const autoConnect = !isWhatsappWebManualOnly(account.id, account.phone);
  await setWhatsappWebAccountAutoConnect(session.organizationId, accountId, autoConnect);

  try {
    const connection = await startWhatsappWeb(session.organizationId, account.id);
    return Response.json({
      account: { ...connection, label: account.label, autoConnect },
    });
  } catch (error) {
    return apiError(
      409,
      "whatsapp_web_unavailable",
      error instanceof Error ? error.message : "No se pudo iniciar WhatsApp Web"
    );
  }
});

export const DELETE = withAuth(async (session, req: Request) => {
  const body = await parseBody(req, accountBody.required());
  if (!body.ok) return body.response;
  const account = await getWhatsappWebAccount(session.organizationId, body.data.accountId);
  if (!account) return apiError(404, "not_found", "No se encontró esa cuenta de WhatsApp");
  if (account.connector !== "web") {
    return apiError(409, "wrong_connector", "Esta línea se administra desde su panel de conexión.");
  }

  await setWhatsappWebAccountAutoConnect(session.organizationId, account.id, false);
  await stopWhatsappWeb(account.id, true);
  return Response.json({ ok: true, accountId: account.id });
});
