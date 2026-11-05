// Consulta códigos con API/WhatsApp simulados: no consume ni entrega códigos reales.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";
import { chromium } from "playwright";

const root = process.cwd();
const out = path.join(root, ".tmp", "code-session-e2e");
await mkdir(out, { recursive: true });
await build({ stdin: { loader: "tsx", resolveDir: root, contents: `import React from "react";import {createRoot} from "react-dom/client";import {StreamingBoxCodesClient} from "${path.join(root, "src/components/sales/streaming-box-codes-client").replaceAll("\\", "/")}";createRoot(document.getElementById("root")).render(<StreamingBoxCodesClient embedded initialSubscriptionId="8255" conversationId="cv_test"/>);` },
  bundle: true, platform: "browser", jsx: "automatic", outfile: path.join(out, "app.js"), alias: { "@": path.join(root, "src") }, define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" } });
const css = await postcss([tailwindcss, autoprefixer]).process(await readFile("src/app/globals.css", "utf8"), { from: "src/app/globals.css" });
await writeFile(path.join(out, "app.css"), css.css);
const server = createServer(async (req, res) => {
  if (req.url === "/app.js" || req.url === "/app.css") {
    res.setHeader("content-type", req.url.endsWith("js") ? "text/javascript" : "text/css");
    return res.end(await readFile(path.join(out, req.url.slice(1))));
  }
  res.setHeader("content-type", "text/html");
  res.end('<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root" style="padding:12px;max-width:1100px;margin:auto"></div><script src="/app.js"></script></body></html>');
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.setDefaultTimeout(10000);
const errors = [];
page.on("pageerror", (err) => errors.push(err.message));
let valid = true;
let refreshAllowed = true;
let refreshCount = 0;
let generated = 0;
let delivered = 0;
let codeAttempts = 0;
let rejection = null;
await page.route("https://strbx.com.co/api/**", async (route) => {
  const request = route.request(); const url = new URL(request.url());
  const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  if (url.pathname === "/api/auth/me") return json({ user: { role: "admin", email: "admin@example.test" } });
  if (url.pathname === "/api/auth/refresh") { refreshCount++; if (refreshAllowed) valid = true; return json({ ok: refreshAllowed }, refreshAllowed ? 200 : 401); }
  if (url.pathname === "/api/auth/login") { valid = true; return json({ ok: true }); }
  if (url.pathname === "/api/codes/netflix/request") {
    codeAttempts++;
    assert.equal(request.method(), "POST");
    assert.equal(request.postDataJSON().orderNumber, "8255");
    if (!valid) return json({ message: "No autorizado." }, 401);
    if (rejection) return json({ message: "Límite de códigos alcanzado." }, rejection);
    generated++;
    // Deja el intento en vuelo para comprobar que un doble clic no duplica efectos.
    await new Promise((resolve) => setTimeout(resolve, 50));
    return json({ ok: true, code: `12345${generated}`, platform: "Netflix", orderNumber: "8255" });
  }
  throw new Error(`Petición externa inesperada: ${url.pathname}`);
});
await page.route(`${base}/api/conversations/**`, async (route) => {
  assert.equal(route.request().url(), `${base}/api/conversations/cv_test/messages`);
  assert.match(route.request().postDataJSON().text, /Tu código de acceso de Netflix es:/);
  delivered++; await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ messageId: `msg_${delivered}` }) });
});
async function requestCode() {
  await page.getByRole("button", { name: "Inicio", exact: true }).click();
  await page.getByText("Código enviado a la conversación de WhatsApp.", { exact: true }).waitFor();
}
try {
  await page.goto(base);
  await page.getByRole("button", { name: "Netflix", exact: true }).click();
  for (let i = 0; i < 3; i++) await requestCode();
  assert.equal(generated, 3); assert.equal(delivered, 3);
  valid = false;
  await page.getByRole("button", { name: "Inicio", exact: true }).evaluate((button) => { button.click(); button.click(); });
  await page.getByText("Código enviado a la conversación de WhatsApp.", { exact: true }).waitFor();
  assert.equal(refreshCount, 1); assert.equal(generated, 4); assert.equal(delivered, 4);
  assert.equal(codeAttempts, 5); // Tres previos, un 401 sin efecto y un reintento efectivo.
  valid = false; refreshAllowed = false;
  await page.getByRole("button", { name: "Inicio", exact: true }).click();
  await page.getByRole("heading", { name: "Conectar con Streaming Box" }).waitFor();
  await page.getByText(/Tu sesión de Streaming Box venció/).waitFor();
  assert.equal(generated, 4); assert.equal(delivered, 4); assert.equal(refreshCount, 2);
  await page.getByLabel("Correo", { exact: true }).fill("admin@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("demo-only");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.getByRole("button", { name: "Inicio", exact: true }).waitFor();
  assert.equal(await page.getByLabel("ID de suscripción", { exact: false }).inputValue(), "8255");
  assert.equal(await page.getByRole("button", { name: "Netflix", exact: true }).getAttribute("aria-pressed"), "true");
  assert.equal(generated, 4); // Login no vuelve a pedir el código.
  rejection = 429;
  await page.getByRole("button", { name: "Inicio", exact: true }).click();
  await page.getByText("Límite de códigos alcanzado.", { exact: true }).waitFor();
  assert.equal(refreshCount, 2); assert.equal(generated, 4); assert.equal(delivered, 4);
  await page.setViewportSize({ width: 360, height: 780 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: path.join(out, "mobile.png"), fullPage: true });
  assert.deepEqual(errors, []);
  console.log("Códigos UI: 3 consultas + sesión vencida recuperada sin duplicar, doble clic, login sin perder ID/plataforma, límite 429 y móvil: OK. Cero consultas/envíos reales.");
} catch (err) { console.error("UI:", errors, (await page.locator("body").innerText()).slice(0, 1200)); throw err;
} finally { await browser.close(); server.close(); }
