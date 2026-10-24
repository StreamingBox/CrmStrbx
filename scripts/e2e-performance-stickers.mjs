// Interfaz real con datos ficticios y HTTP local: no requiere una cuenta ni envía a WhatsApp.
import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { build } from "esbuild";
import { chromium } from "playwright";

const root = process.cwd();
const artifactDir = await mkdtemp(path.join(os.tmpdir(), "crm-performance-ui-"));
const compiled = await build({
  stdin: { contents: 'import React from "react"; import {createRoot} from "react-dom/client"; import {InboxClient} from "@/components/inbox/inbox-client"; createRoot(document.getElementById("root")).render(<InboxClient channels={["whatsapp"]} />);',
    resolveDir: root, sourcefile: "performance-fixture.tsx", loader: "tsx" },
  bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
  alias: { "@": path.join(root, "src") }, define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
  plugins: [{ name: "fixture-next-context", setup(builder) {
    builder.onResolve({ filter: /^next\/(navigation|link)$/ }, (args) => ({ path: args.path, namespace: "fixture" }));
    builder.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({ resolveDir: root, loader: "jsx", contents:
      args.path === "next/link" ? 'import React from "react"; export default function Link({href,children,...props}) {return <a href={typeof href === "string" ? href : href.pathname} {...props}>{children}</a>}'
        : 'export const useSearchParams=()=>new URLSearchParams(window.location.search);export const usePathname=()=>window.location.pathname;export const useRouter=()=>({push(){},refresh(){}});' }));
  } }],
});
const cssDir = path.join(root, ".next/static/css");
const styles = (await Promise.all((await readdir(cssDir)).filter((file) => file.endsWith(".css"))
  .map((file) => readFile(path.join(cssDir, file), "utf8")))).join("\n");
let webp = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
const conversation = (id, name) => ({ id, channel: "whatsapp", contact: { id: `ct_${id}`, name,
  phone: "573000000001", whatsappAddressAvailable: true, isGroup: false, clientNumber: null,
  isReseller: false, resellerNumber: null, countryFlag: null, profilePhotoUrl: null },
  whatsappAccount: { id: "line_fixture", label: "Línea ficticia", phone: "573000000002" },
  stageName: "Nuevo", tags: [], aiEnabled: false, handoffAt: null, handoffReason: null,
  lastInboundAt: "2026-10-24T10:00:00Z", lastMessageAt: "2026-10-24T10:30:00Z", unreadCount: 0,
  windowOpen: true, windowRemainingMs: 86400000, windowPolicyApplies: false, humanWindow: null,
  composer: { media: true, structured: true }, preview: "Prueba ficticia", anuncio: null });
const conversations = [conversation("cv_fixture", "Cliente de prueba"), conversation("cv_other", "Otro chat ficticio"),
  ...Array.from({ length: 1007 }, (_, index) => conversation(`cv_fake_${index}`, `Chat ficticio ${index}`))];
const messages = Array.from({ length: 160 }, (_, index) => ({ id: `msg_${String(index).padStart(3, "0")}`,
  conversationId: "cv_fixture", direction: index % 2 ? "out" : "in", type: "text", text: `Mensaje ficticio ${index}`,
  senderName: null, status: "delivered", error: null, aiGenerated: false, origin: "manual", editedAt: null,
  replyToMessageId: null, replyToText: null, replyToSenderName: null, replyToType: null, media: null,
  createdAt: new Date(Date.UTC(2026, 9, 24, 10, 0, index)).toISOString() }));
const media = (assetId, status = "available") => ({ assetId, kind: "sticker", mimeType: "image/webp",
  fileName: null, fileSize: webp.length, caption: null, fetchStatus: status, payload: null });
messages[158] = { ...messages[158], type: "sticker", text: null, media: media("asset_failed", "failed") };
messages[157] = { ...messages[157], text: null }; // Aviso vacío heredado: se conserva en API, no se dibuja.
const clients = new Set();
const requests = [];
const sends = [];
let galleryFailures = 1;
let mediaFailures = 1;
let activeLists = 0;
let maxActiveLists = 0;
let historyState = "complete";
const json = (response, status, body) => { response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }); response.end(JSON.stringify(body)); };
const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  const route = url.pathname;
  if (route.startsWith("/api/")) requests.push({ url: request.url, method: request.method });
  if (route === "/fixture.js") { response.setHeader("Content-Type", "text/javascript; charset=utf-8"); return response.end(compiled.outputFiles[0].contents); }
  if (route === "/fixture.css") { response.setHeader("Content-Type", "text/css; charset=utf-8"); return response.end(styles); }
  if (route === "/api/events") {
    response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    response.write(": conectado\n\n"); clients.add(response); request.on("close", () => clients.delete(response)); return;
  }
  if (route === "/api/conversations") {
    activeLists++; maxActiveLists = Math.max(activeLists, maxActiveLists);
    await new Promise((resolve) => setTimeout(resolve, 60));
    activeLists--;
    const ids = url.searchParams.get("ids")?.split(",");
    return json(response, 200, { conversations: ids ? conversations.filter((item) => ids.includes(item.id)) : conversations,
      syncedAt: new Date(Date.now() - 1000).toISOString() });
  }
  if (route.endsWith("/sync")) return json(response, request.method === "POST" ? 202 : 200,
    { sync: { state: request.method === "POST" ? "running" : "completed", messagesChecked: 100, historyState } });
  if (route.endsWith("/messages/media") && request.method === "POST") {
    let body = ""; for await (const part of request) body += part;
    sends.push(JSON.parse(body));
    await new Promise((resolve) => setTimeout(resolve, 100));
    messages.push({ ...messages[159], id: "msg_sent_sticker", type: "sticker", text: null, direction: "out",
      createdAt: "2026-10-24T11:00:00Z", media: media("asset_one") });
    return json(response, 201, { messageId: "msg_sent_sticker" });
  }
  if (route.endsWith("/messages")) {
    const limit = Number(url.searchParams.get("limit") || messages.length);
    const before = url.searchParams.get("before");
    const end = before ? messages.findIndex((item) => item.id === before) : messages.length;
    const page = messages.slice(Math.max(0, end - limit), end);
    return json(response, 200, { messages: page, hasMore: end > limit, nextBefore: page[0]?.id ?? null });
  }
  if (route === "/api/stickers") {
    if (galleryFailures-- > 0) return json(response, 503, { error: { message: "Fallo ficticio temporal" } });
    return json(response, 200, { stickers: [{ assetId: "asset_one", url: "/api/media/asset_one", animated: false },
      { assetId: "asset_two", url: "/api/media/asset_two", animated: true }], unavailable: 1 });
  }
  if (route.startsWith("/api/media/")) {
    if (route.endsWith("asset_failed") && mediaFailures-- > 0) return json(response, 410, {});
    response.setHeader("Content-Type", "image/webp"); return response.end(webp);
  }
  if (route.startsWith("/api/contacts/")) return json(response, 200, { contact: { notes: "", ficha: {} }, stage: null, lead: null, anuncio: null });
  if (route === "/api/pipeline/stages") return json(response, 200, { stages: [] });
  if (route === "/api/conversation-tags") return json(response, 200, { tags: [] });
  if (route === "/api/quick-replies") return json(response, 200, { replies: [] });
  if (route === "/api/templates") return json(response, 200, { templates: [] });
  if (route.startsWith("/api/conversations/")) return json(response, 200, { conversation: conversations[0] });
  if (route.startsWith("/api/")) return json(response, 404, {});
  response.setHeader("Content-Type", "text/html");
  response.end('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><style>html,body,#root{height:100%;margin:0}#root{display:flex;flex-direction:column}</style></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>');
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const browser = await chromium.launch(process.platform === "win32" ? { channel: "msedge", headless: true } : { headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
try {
  webp = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 32; canvas.height = 32;
    const context = canvas.getContext("2d"); context.fillStyle = "#15a377"; context.fillRect(4, 4, 24, 24);
    return canvas.toDataURL("image/webp").split(",")[1];
  }), "base64");
  await page.goto(`http://127.0.0.1:${address.port}/inbox`);
  await page.getByText("Cliente de prueba", { exact: true }).first().click();
  await page.waitForFunction(() => document.querySelectorAll("[data-message-id]").length === 79);
  assert.equal(await page.locator('[data-message-id="msg_157"]').count(), 0);
  await page.getByRole("button", { name: "Actualizar esta conversación desde WhatsApp", exact: true }).click();
  await page.getByText("Chat actualizado: 100 mensajes revisados.", { exact: true }).waitFor();
  assert.equal(requests.filter((item) => item.url.endsWith("/cv_fixture/sync") && item.method === "POST").length, 1);
  assert(!requests.some((item) => item.url.startsWith("/api/whatsapp-web/sync")), "El refresco individual no inicia una revisión global");
  historyState = "partial";
  await page.getByRole("button", { name: "Actualizar esta conversación desde WhatsApp", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Historial parcial" }).waitFor();
  assert.equal(await page.getByText("Chat actualizado: 100 mensajes revisados.", { exact: true }).count(), 0);
  await page.waitForTimeout(300);
  const threadRequests = requests.filter((item) => /\/messages\?/.test(item.url)).length;
  for (let index = 0; index < 100; index++) for (const client of clients) client.write('event: conversation.updated\ndata: {"conversation":{"id":"cv_fixture"}}\n\n');
  await page.waitForTimeout(700);
  const targeted = requests.filter((item) => item.url.startsWith("/api/conversations?ids="));
  assert(targeted.length > 0 && targeted.length <= 3, "Una ráfaga debe agrupar consultas dirigidas");
  assert.equal(maxActiveLists, 1, "Nunca debe haber dos refrescos de lista en vuelo");
  assert.equal(requests.filter((item) => /\/messages\?/.test(item.url)).length, threadRequests, "Un cambio de metadatos no recarga el hilo");
  await page.getByLabel("Mensajes de la conversación", { exact: true }).evaluate((element) => { element.scrollTop = 0; });
  const anchorBefore = await page.locator('[data-message-id="msg_080"]').boundingBox();
  await page.getByRole("button", { name: "Cargar mensajes anteriores", exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll("[data-message-id]").length === 159);
  const anchorAfter = await page.locator('[data-message-id="msg_080"]').boundingBox();
  assert(anchorBefore && anchorAfter && Math.abs(anchorBefore.y - anchorAfter.y) < 12, "Cargar anteriores conserva la posición visible");
  const failed = page.locator('[data-message-id="msg_158"]');
  await failed.getByRole("button", { name: "Reintentar descarga" }).click();
  await failed.getByRole("alert").waitFor();
  await failed.getByRole("button", { name: "Reintentar descarga" }).click();
  await failed.locator("img").waitFor({ state: "visible" });
  await page.setViewportSize({ width: 390, height: 844 });
  const detailsBackdrop = page.getByRole("button", { name: "Cerrar los detalles", exact: true });
  if (await detailsBackdrop.isVisible()) await detailsBackdrop.click({ position: { x: 5, y: 5 } });
  await page.getByPlaceholder("Escribe una respuesta…").fill("Borrador conservado");
  await page.getByRole("button", { name: "Elegir sticker", exact: true }).click();
  await page.getByRole("dialog", { name: "Stickers importados de WhatsApp" }).getByRole("alert").waitFor();
  await page.getByRole("button", { name: "Actualizar stickers" }).click();
  await page.getByRole("button", { name: "Enviar sticker 1", exact: true }).waitFor();
  const bounds = await page.getByRole("dialog", { name: "Stickers importados de WhatsApp" }).boundingBox();
  assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390, "El selector debe caber en el teléfono");
  await page.screenshot({ path: path.join(artifactDir, "stickers-mobile.png") });
  await page.getByRole("button", { name: "Enviar sticker 1", exact: true }).click();
  await page.getByRole("dialog", { name: "Stickers importados de WhatsApp" }).waitFor({ state: "hidden" });
  assert.deepEqual(sends, [{ stickerAssetId: "asset_one" }]);
  assert.equal(await page.getByPlaceholder("Escribe una respuesta…").inputValue(), "Borrador conservado");
  await page.locator('[data-message-id="msg_sent_sticker"] img').waitFor({ state: "visible" });
  assert.deepEqual(errors, [], "La interfaz no debe producir errores JavaScript");
  console.log(JSON.stringify({ ok: true, initialMessages: 80, olderMessages: 160, burstEvents: 100,
    hiddenEmptyMessages: 1, partialHistoryNotice: "verified",
    targetedRefreshes: targeted.length, maxConcurrentLists: maxActiveLists, nativeStickerSends: sends.length,
    recoveryAndGalleryFailure: "verified", mobileScreenshot: path.join(artifactDir, "stickers-mobile.png") }));
} catch (error) {
  console.error(JSON.stringify({ errors, requests: requests.slice(0, 15), fixtureText: (await page.locator("body").innerText()).slice(0, 1500), artifactDir }));
  await page.screenshot({ path: path.join(artifactDir, "failure.png") });
  throw error;
} finally {
  for (const client of clients) client.end();
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
