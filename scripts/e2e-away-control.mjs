// UI real con persistencia HTTP simulada; nunca activa disponibilidad en producción.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";
import { chromium } from "playwright";

const root = process.cwd(); const out = path.join(root, ".tmp/away-e2e"); await mkdir(out, { recursive: true });
await build({ stdin: { loader: "tsx", resolveDir: root, contents: `import React from "react";import{createRoot}from"react-dom/client";import{AvailabilityControl}from"${path.join(root, "src/components/availability-control").replaceAll("\\", "/")}";const params=new URLSearchParams(location.search);const collapsed=params.get("collapsed")==="true";createRoot(document.getElementById("root")).render(<div style={{display:"flex",height:"100vh"}}><aside className="nav-dark" style={{width:collapsed?64:224,padding:8,flexShrink:0}}><AvailabilityControl collapsed={collapsed} role={params.get("role")||"owner"}/></aside><main style={{flex:1,padding:12}}><h1>Conversación</h1></main></div>);` }, bundle: true,
  platform: "browser", jsx: "automatic", outfile: path.join(out, "app.js"), alias: { "@": path.join(root, "src") }, define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" } });
await writeFile(path.join(out, "app.css"), (await postcss([tailwindcss, autoprefixer]).process(await readFile("src/app/globals.css", "utf8"), { from: "src/app/globals.css" })).css);
let enabled = false; let writes = 0;
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  if (pathname === "/api/settings/availability") {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    if (req.method === "PUT") { writes++; enabled = JSON.parse(Buffer.concat(chunks).toString()).enabled; }
    res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ enabled }));
  }
  if (["/app.js", "/app.css"].includes(pathname)) { res.setHeader("content-type", pathname.endsWith("js") ? "text/javascript" : "text/css"); return res.end(await readFile(path.join(out, pathname.slice(1)))); }
  res.setHeader("content-type", "text/html"); res.end('<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div></body><script src="/app.js"></script></html>');
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true }); const page = await browser.newPage(); page.setDefaultTimeout(10000);
const errors = []; page.on("pageerror", (error) => errors.push(error.message));
const activate = () => page.getByRole("button", { name: "Activar modo no disponible", exact: true });
const deactivate = () => page.getByRole("button", { name: "Desactivar modo no disponible", exact: true });
const trigger = () => page.getByRole("button", { name: "Disponibilidad de atención", exact: true });
const panel = () => page.getByRole("dialog", { name: "Disponibilidad de atención", exact: true });
async function openPanel() { await trigger().click(); await panel().waitFor(); }
try {
  await page.goto(base); assert.equal(await panel().isVisible(), false); await openPanel();
  await activate().waitFor(); await page.waitForFunction(() => !document.querySelector('button[aria-label="Activar modo no disponible"]').disabled);
  await page.getByText("En este momento no estamos disponibles. Revisa nuestro horario de atención; una vez estemos conectados te responderemos.", { exact: true }).waitFor();
  await activate().evaluate((button) => { button.click(); button.click(); });
  await deactivate().waitFor(); assert.equal(writes, 1); assert.equal(enabled, true);
  await page.reload(); await openPanel(); await deactivate().waitFor(); assert.equal(enabled, true);
  await page.setViewportSize({ width: 360, height: 780 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: path.join(out, "mobile-active.png"), fullPage: true });
  await page.keyboard.press("Escape"); await panel().waitFor({ state: "hidden" });
  assert.equal(await trigger().evaluate((button) => document.activeElement === button), true);
  await openPanel(); await page.mouse.click(355, 775); await panel().waitFor({ state: "hidden" });
  await openPanel();
  await deactivate().click(); await activate().waitFor(); assert.equal(enabled, false); assert.equal(writes, 2);
  // Una respuesta GET vieja no debe deshacer visualmente un PUT más reciente.
  let releaseRead; let staleReadStarted;
  const started = new Promise((resolve) => { staleReadStarted = resolve; });
  await page.route(`${base}/api/settings/availability`, async (route) => {
    if (route.request().method() === "GET") { staleReadStarted(); await new Promise((resolve) => { releaseRead = resolve; }); await route.fulfill({ status: 200, contentType: "application/json", body: '{"enabled":false}' }); }
    else await route.continue();
  });
  await page.evaluate(() => window.dispatchEvent(new Event("focus"))); await started;
  await activate().click(); await deactivate().waitFor(); releaseRead(); await page.waitForTimeout(100);
  assert.equal(await deactivate().isVisible(), true); await page.unroute(`${base}/api/settings/availability`);
  // Cambiar de rol oculta el control de escritura.
  await page.goto(`${base}/?role=member`); await openPanel(); await page.getByText("No disponible · aviso automático activo", { exact: true }).waitFor();
  assert.equal(await deactivate().count(), 0);
  // Fallo de escritura: muestra error y relee el estado real.
  await page.goto(base); await openPanel(); await deactivate().waitFor();
  await page.route(`${base}/api/settings/availability`, (route) => route.request().method() === "PUT"
    ? route.fulfill({ status: 500, contentType: "application/json", body: '{"error":{"message":"No se pudo guardar disponibilidad"}}' }) : route.continue());
  await deactivate().click(); await page.getByRole("alert").waitFor(); assert.match(await page.getByRole("alert").textContent(), /No se pudo guardar disponibilidad/);
  assert.equal(enabled, true); assert.equal(await deactivate().isVisible(), true);
  await page.unroute(`${base}/api/settings/availability`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${base}/?collapsed=true`);
  const box = await trigger().boundingBox(); assert(box.width <= 48 && box.height <= 44);
  assert.equal(await panel().isVisible(), false);
  await page.screenshot({ path: path.join(out, "collapsed.png"), fullPage: true });
  await openPanel(); const popup = await panel().boundingBox(); assert(popup.width <= 320 && popup.x >= box.x + box.width);
  await page.getByRole("button", { name: "Cerrar disponibilidad", exact: true }).click(); await panel().waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  console.log("Ausencia UI: lateral compacto/expandido, panel flotante, Escape/clic fuera, activación, persistencia, GET tardío, rol, fallo y móvil: OK. Sin mensajes ni cambios reales.");
} finally { await browser.close(); server.close(); }
