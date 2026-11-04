// UI real con API y WhatsApp simulados. Nunca llama al sitio ni a clientes reales.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";
import { chromium } from "playwright";

const root = process.cwd();
const out = path.join(root, ".tmp", "support-e2e");
await mkdir(out, { recursive: true });
const entry = `import React from "react";
import {createRoot} from "react-dom/client";
import {StreamingBoxSupportClient} from "${path.join(root, "src/components/sales/streaming-box-support-client").replaceAll("\\", "/")}";
function App(){const [visible,setVisible]=React.useState(true);return <><button id="leave" onClick={()=>setVisible(false)}>Cambiar chat</button>{visible ? <StreamingBoxSupportClient embedded initialSubscriptionId="8147" conversationId="cv_original" contactName="Cliente de prueba" /> : <p>Otro chat abierto</p>}</>};
createRoot(document.getElementById("root")).render(<App/>);`;
await build({ stdin: { contents: entry, resolveDir: root, loader: "tsx" }, outfile: path.join(out, "app.js"), bundle: true,
  platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" }, alias: { "@": path.join(root, "src") } });
const css = await postcss([tailwindcss, autoprefixer]).process(await readFile(path.join(root, "src/app/globals.css"), "utf8"), { from: path.join(root, "src/app/globals.css") });
await writeFile(path.join(out, "app.css"), css.css);
let scenario = "replaced";
let saved = [];
let externalWrites = 0;
let deliveries = 0;
let calls = [];
const ticket = () => ({ id: 71, ticketCode: "SOP-TEST", subscriptionId: 8147, platformName: "Netflix", status: scenario === "pending" ? "open" : "resolved",
  observation: "La cuenta de prueba no permite ingresar", resolutionType: scenario === "pending" ? null : "replaced",
  newAccountId: scenario === "pending" ? null : 901, resolutionMessage: scenario === "pending" ? "" : "Tu cuenta ha sido reemplazada por: DEMO DE PRUEBA", createdAt: "2026-11-04T12:00:00Z" });
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const chunks = []; for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString();
  const json = (data, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
  if (url.pathname === "/auth/me") return json({ user: { role: "admin", email: "admin@example.test" } }, scenario === "signed-out" ? 401 : 200);
  if (url.pathname === "/auth/refresh") return json({}, 401);
  if (url.pathname === "/support/tickets" && req.method === "POST") {
    externalWrites++;
    assert.match(req.headers["content-type"], /multipart\/form-data; boundary=/);
    assert.match(body, /name="subscriptionId"/); assert.match(body, /name="evidence"/);
    if (scenario === "invalid") return json({ message: "La cuenta ya venció" }, 400);
    saved = [ticket()];
    if (scenario === "slow") await new Promise((resolve) => setTimeout(resolve, 400));
    return json({ ok: true, ticket: saved[0], autoResolved: scenario !== "pending", autoNoStock: scenario === "pending" }, 201);
  }
  if (url.pathname === "/admin/support-tickets") return json({ tickets: saved });
  if (url.pathname.startsWith("/api/conversations/")) {
    if (req.method === "GET") return json({ tickets: calls.some((call) => call.action === "deliver") ? [{ ticketId: 71, status: "sent" }] : [] });
    const payload = JSON.parse(body); calls.push({ url: url.pathname, ...payload });
    if (payload.action === "register") return json({ status: "registered" });
    deliveries++;
    if (scenario === "send-failed") return json({ error: { code: "delivery_uncertain", message: "Envío sin confirmar. Revisa el historial." } }, 502);
    return json({ status: "sent", messageId: "msg_demo" });
  }
  if (url.pathname === "/app.js" || url.pathname === "/app.css") {
    res.setHeader("content-type", url.pathname.endsWith("js") ? "text/javascript" : "text/css");
    return res.end(await readFile(path.join(out, url.pathname.slice(1))));
  }
  res.setHeader("content-type", "text/html");
  return res.end('<!doctype html><html class="dark"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root" style="max-width:1100px;margin:auto;padding:12px"></div><script src="/app.js"></script></body></html>');
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.setDefaultTimeout(10000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
// Reescribir solicitudes por el mismo handler local sin CORS ni credenciales reales.
await page.route("https://strbx.com.co/api/**", async (route) => {
  const request = route.request();
  const response = await page.request.fetch(request.url().replace("https://strbx.com.co/api", base), {
    method: request.method(), headers: request.headers(), data: request.postDataBuffer() || undefined,
  });
  await route.fulfill({ response });
});
async function reset(next) {
  scenario = next; saved = []; externalWrites = 0; deliveries = 0; calls = [];
  await page.goto(base); await page.getByRole("heading", { name: "Cuéntanos qué sucede" }).waitFor();
}
async function fill() {
  await page.getByLabel("¿Qué problema presenta?").fill("La cuenta de prueba no permite ingresar");
  await page.locator('input[type="file"]').setInputFiles({ name: "error.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jY9sAAAAASUVORK5CYII=", "base64") });
}
try {
  await reset("replaced"); await fill();
  await page.getByRole("button", { name: "Enviar solicitud", exact: true }).click();
  await page.getByText("Reemplazo enviado a este chat.", { exact: true }).waitFor();
  assert.equal(externalWrites, 1); assert.equal(deliveries, 1);
  assert(calls.every((call) => call.url === "/api/conversations/cv_original/support"));
  await page.getByRole("button", { name: "Actualizar", exact: true }).click();
  await page.getByText("Reemplazo enviado a este chat.", { exact: true }).waitFor();
  assert.equal(deliveries, 1);
  await page.screenshot({ path: path.join(out, "desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 360, height: 780 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: path.join(out, "mobile.png"), fullPage: true });
  await reset("pending"); await fill(); await page.getByRole("button", { name: "Enviar solicitud", exact: true }).click();
  await page.getByText(/No hay stock para el reemplazo automático/).waitFor();
  assert.equal(deliveries, 0); assert.equal(externalWrites, 1);
  await reset("invalid"); await fill(); await page.getByRole("button", { name: "Enviar solicitud", exact: true }).click();
  await page.getByText("La cuenta ya venció", { exact: true }).waitFor(); assert.equal(deliveries, 0);
  await reset("send-failed"); await fill(); await page.getByRole("button", { name: "Enviar solicitud", exact: true }).click();
  await page.getByRole("button", { name: /Enviar reemplazo a/ }).waitFor();
  assert.equal(await page.getByRole("button", { name: /Enviar reemplazo a/ }).isDisabled(), true);
  assert.equal(externalWrites, 1); assert.equal(deliveries, 1);
  await reset("slow"); await fill(); await page.getByRole("button", { name: "Enviar solicitud", exact: true }).click();
  await page.locator("#leave").click();
  await page.waitForTimeout(700);
  assert.equal(externalWrites, 1); assert.equal(deliveries, 1);
  assert(calls.every((call) => call.url === "/api/conversations/cv_original/support"));
  scenario = "signed-out"; await page.goto(base);
  await page.getByRole("heading", { name: "Conecta tu cuenta admin de Streaming Box" }).waitFor();
  assert.deepEqual(errors, []);
  console.log("Soporte UI: reemplazo inmediato, seguimiento sin duplicar, pendiente sin stock, rechazo, envío incierto, cambio de chat, login y móvil 360px: OK. Cero llamadas reales.");
} catch (error) {
  console.error("UI errors:", errors, "Rendered:", (await page.locator("body").innerText()).slice(0, 1500));
  throw error;
} finally { await browser.close(); server.close(); }
