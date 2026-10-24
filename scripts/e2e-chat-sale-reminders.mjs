import mysql from "mysql2/promise";

/**
 * E2E de registro de venta, paso inmediato a Cliente e idempotencia del
 * recordatorio. Usa el webhook local simulado y no realiza una venta real ni
 * envía mensajes a clientes.
 *
 * Requiere: CRM local con MariaDB migrada, STREAMING_BOX_SALES=on,
 * WA_MOCK_ENABLED=true, WHATSAPP_TRANSPORT=meta y META_GRAPH_BASE_URL al mock.
 * Uso: node --env-file=.env.e2e-058 scripts/e2e-chat-sale-reminders.mjs
 */
const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const suffix = Math.random().toString(36).slice(2, 9).toUpperCase();
const phoneNumberId = `PN-SALE-${suffix}`;
const contactName = `ClienteVenta${suffix}`;
const subscriptionId = 950_000_000 + Math.floor(Math.random() * 40_000_000);
const orderId = 1_900_000_000 + Math.floor(Math.random() * 100_000_000);
let cookie = "";
let failures = 0;
let checks = 0;

function ok(name, condition, extra = "") {
  checks++;
  if (condition) console.log(`  ✓ ${name}`);
  else {
    failures++;
    console.log(`  ✗ ${name}${extra ? ` — ${extra}` : ""}`);
  }
}

async function api(path, options = {}) {
  const response = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      origin: BASE,
      ...(cookie ? { cookie } : {}),
      ...(options.headers ?? {}),
    },
  });
  const cookies = response.headers.getSetCookie?.() ?? [];
  if (cookies.length) cookie = cookies.map((value) => value.split(";")[0]).join("; ");
  const json = await response.clone().json().catch(() => null);
  return { response, json };
}

const waitFor = async (predicate, timeoutMs = 15_000) => {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (await predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
};

async function main() {
  const sql = await mysql.createConnection(process.env.DATABASE_URL);
  try {
  console.log("== Inicio de sesión de pruebas ==");
  const email = "e2e@vocero.test";
  const password = "password-e2e-123";
  let login = await api("/api/auth/sign-up/email", {
    method: "POST",
    body: JSON.stringify({ email, password, name: "Operador E2E" }),
  });
  if (!login.response.ok) {
    login = await api("/api/auth/sign-in/email", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  }
  ok("operador de pruebas autenticado", login.response.ok);
  if (!login.response.ok) return;

  const connection = await api("/api/settings/whatsapp", {
    method: "PUT",
    body: JSON.stringify({
      wabaId: `WABA-${suffix}`,
      phoneNumberId,
      token: `token-${suffix}`,
    }),
  });
  ok("línea conectada al mock de WhatsApp", connection.response.ok);

  const inbound = await api("/api/dev/wa-mock/inbound", {
    method: "POST",
    body: JSON.stringify({
      phoneNumberId,
      from: `57300${String(Math.floor(Math.random() * 10_000_000)).padStart(7, "0")}`,
      name: contactName,
      text: "Quiero comprar una cuenta",
      waMessageId: `wamid.e2e.sale.${suffix}`,
    }),
  });
  ok("contacto ficticio creado por el mock local", inbound.response.ok);

  let conversation = null;
  await waitFor(async () => {
    const list = await api("/api/conversations");
    conversation = list.json?.conversations?.find((row) => row.contact?.name === contactName) ?? null;
    return Boolean(conversation);
  });
  ok("conversación individual disponible", Boolean(conversation));
  if (!conversation) return;

  const payload = {
    orderId,
    orderCode: `ORD-E2E-${suffix}`,
    items: [{
      subscriptionId,
      accountId: 970_000_000 + Math.floor(Math.random() * 20_000_000),
      platformPriceId: 123,
      platformName: "Plataforma E2E",
      durationDays: 30,
    }],
  };

  console.log("\n== Registro de venta confirmado (sin cobrar ni enviar WhatsApp) ==");
  const registration = await api(`/api/conversations/${conversation.id}/sales`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  ok("venta guardada para seguimiento", registration.response.status === 200, JSON.stringify(registration.json));
  ok("lead pasó a Cliente", registration.json?.leadMoved === true);
  ok("un recordatorio con fechas de Bogotá", registration.json?.reminders?.length === 1);
  const reminder = registration.json?.reminders?.[0];
  const [savedLine] = await sql.execute(
    `select source_phone_number_id, source_whatsapp_web_account_id
       from sale_reminder
      where conversation_id = ? and subscription_id = ?`,
    [conversation.id, subscriptionId]
  );
  ok(
    "se fijó la línea que recibió el chat",
    savedLine.length === 1 &&
      savedLine[0].source_phone_number_id === phoneNumberId &&
      savedLine[0].source_whatsapp_web_account_id === null
  );

  const board = await api("/api/pipeline/board");
  const lead = board.json?.leads?.find((row) => row.contact?.name === contactName);
  const clientStage = board.json?.stages?.find((stage) => stage.id === lead?.stageId);
  ok("el Pipeline refleja la etapa Cliente", clientStage?.name === "Cliente", clientStage?.name ?? "sin etapa");

  console.log("\n== Repetir el registro no duplica ==");
  const replay = await api(`/api/conversations/${conversation.id}/sales`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  ok("el reintento responde 200", replay.response.status === 200);
  ok("el reintento no agrega otro recordatorio", replay.json?.registered === 0);
  ok("las fechas del recordatorio se conservan",
    replay.json?.reminders?.[0]?.expiresOn === reminder?.expiresOn &&
    replay.json?.reminders?.[0]?.remindOn === reminder?.remindOn);

  console.log("\n== Una suscripción no puede reasignarse a otro pedido ==");
  const conflict = await api(`/api/conversations/${conversation.id}/sales`, {
    method: "POST",
    body: JSON.stringify({ ...payload, orderId: orderId + 1 }),
  });
  ok("reutilizar la suscripción responde 409", conflict.response.status === 409);

  console.log(`\n${checks - failures}/${checks} checks correctos`);
  if (failures) process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error("El E2E de venta falló:", error instanceof Error ? error.message : "error desconocido");
  process.exitCode = 1;
});
