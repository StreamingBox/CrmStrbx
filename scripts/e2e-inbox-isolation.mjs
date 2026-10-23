/** Regresión real del InboxClient: cambios de chat, SSE, multimedia y scroll.
 * Ejecutar: node scripts/e2e-inbox-isolation.mjs (solo datos sintéticos locales).
 */
import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import { chromium } from "playwright";

const root = process.cwd();
const conversations = ["A", "B", "C"].map((id) => ({
  id, channel: "whatsapp", contact: {
    id: `contact-${id}`, name: `Conversación ${id}`, phone: null,
    isGroup: false, clientNumber: null, countryFlag: null,
  },
  whatsappAccount: null, stageName: null, tags: [], aiEnabled: false,
  handoffAt: null, handoffReason: null, lastInboundAt: null,
  lastMessageAt: "2026-10-22T20:00:00Z", unreadCount: 0,
  windowOpen: true, windowRemainingMs: 0, windowPolicyApplies: false,
  humanWindow: null, composer: { media: true, structured: false },
  preview: `Historial ${id}`, anuncio: null,
}));
function message(conversationId, index) {
  return {
    id: `${conversationId}-${index}`, conversationId,
    direction: index % 2 ? "out" : "in", type: "text",
    text: `Solo chat ${conversationId}: mensaje ${index}`, senderName: null,
    status: "delivered", error: null, aiGenerated: false,
    origin: "operator", media: null,
    createdAt: new Date(Date.UTC(2026, 9, 22, 19, index)).toISOString(),
  };
}
const histories = Object.fromEntries(["A", "B", "C"].map((id) => [id,
  Array.from({ length: 46 }, (_, index) => {
    const m = message(id, index);
    if (index % 15 === 0) {
      m.type = "image";
      m.media = {
        assetId: `${id}-${index}`, kind: "image", mimeType: "image/svg+xml",
        fileName: "prueba.svg", fileSize: 100, caption: m.text,
        fetchStatus: "available", payload: null,
      };
    }
    return m;
  }),
]));
let failC = false;
let slowA = true;
let mediaLoads = 0;
const messageFetches = { A: 0, B: 0, C: 0 };
const bundle = await build({
  stdin: {
    resolveDir: root, sourcefile: "inbox-regression.tsx", loader: "tsx",
    contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { InboxClient } from './src/components/inbox/inbox-client';
      const streams = new Set();
      window.EventSource = class extends EventTarget {
        constructor() { super(); streams.add(this); }
        close() { streams.delete(this); }
      };
      window.__emit = (type, data) => streams.forEach(s => s.dispatchEvent(new MessageEvent(type, {data: JSON.stringify(data)})));
      localStorage.setItem('vocero.panelOpen', 'false');
      createRoot(document.getElementById('root')).render(<InboxClient channels={['whatsapp']} />);
    `,
  },
  bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" },
  plugins: [{
    name: "navegacion-local",
    setup(b) {
      b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "navigation", namespace: "test" }));
      b.onLoad({ filter: /.*/, namespace: "test" }, () => ({
        contents: "export const useSearchParams = () => new URLSearchParams();", loader: "js",
      }));
    },
  }],
});
const css = await postcss([tailwindcss({ config: path.join(root, "tailwind.config.ts") })])
  .process(await readFile(path.join(root, "src/app/globals.css"), "utf8"), { from: path.join(root, "src/app/globals.css") });
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  function json(data, status = 200) {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(data));
  }
  if (url.pathname === "/bundle.js") { res.setHeader("Content-Type", "text/javascript"); res.end(bundle.outputFiles[0].text); return; }
  if (url.pathname === "/styles.css") { res.setHeader("Content-Type", "text/css"); res.end(css.css); return; }
  if (url.pathname === "/api/conversations") { json({ conversations }); return; }
  const match = url.pathname.match(/^\/api\/conversations\/([ABC])\/messages$/);
  if (match) {
    const id = match[1];
    messageFetches[id]++;
    if (id === "A" && slowA) await new Promise(resolve => setTimeout(resolve, 900));
    if (id === "C" && failC) { json({}, 500); return; }
    // Una respuesta mal asociada tampoco debe pintar otra conversación.
    json({ messages: id === "B" ? [...histories.B, message("A", 999)] : histories[id] });
    return;
  }
  if (url.pathname.startsWith("/api/media/")) {
    await new Promise(resolve => setTimeout(resolve, 450));
    mediaLoads++;
    res.setHeader("Content-Type", "image/svg+xml");
    res.end('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1600"><rect width="900" height="1600" fill="#53759f"/><text x="40" y="800" font-size="70">Imagen de prueba</text></svg>');
    return;
  }
  if (url.pathname === "/api/pipeline/stages") { json({ stages: [] }); return; }
  if (url.pathname === "/api/templates") { json({ templates: [] }); return; }
  if (url.pathname === "/api/quick-replies") { json({ quickReplies: [] }); return; }
  if (url.pathname === "/api/conversation-tags") { json({ tags: [] }); return; }
  if (url.pathname === "/api/agent/brain-status") { json({}, 404); return; }
  if (url.pathname.startsWith("/api/")) { json({ contact: { notes: "", ficha: {} } }); return; }
  res.setHeader("Content-Type", "text/html");
  res.end('<!doctype html><html data-theme="dark"><head><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"></head><body style="height:100dvh;overflow:hidden"><div id="root" style="height:100%"></div><script src="/bundle.js"></script></body></html>');
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {})
  .catch(error => {
    if (!process.env.PLAYWRIGHT_CHANNEL && error.message.includes("Executable doesn't exist")) {
      return chromium.launch({ channel: "chrome" });
    }
    throw error;
  });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const pageErrors = [];
  page.on("pageerror", error => { pageErrors.push(error.message); console.error(error.message); });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const viewport = page.locator("[data-conversation-id]");
  async function select(id) {
    await page.getByRole("button", { name: new RegExp(`Conversación ${id}`) }).click();
  }
  async function assertThread(id) {
    await page.waitForFunction(expected => {
      const v = document.querySelector('[data-conversation-id]');
      return v?.getAttribute('data-conversation-id') === expected && v.querySelectorAll('[data-message-id]').length >= 46;
    }, id);
    assert.equal(await viewport.count(), 1);
    const wrong = await viewport.locator("[data-message-id]").evaluateAll((els, id) =>
      els.map(el => el.getAttribute("data-message-id")).filter(key => !key.startsWith(`${id}-`)), id);
    assert.deepEqual(wrong, [], `Fragmentos ajenos en ${id}`);
  }
  async function assertBottom() {
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-conversation-id]');
      return el && el.scrollHeight - el.clientHeight - el.scrollTop <= 2;
    });
  }
  await select("A");
  await select("B");
  await assertThread("B");
  await page.waitForTimeout(1000);
  await assertThread("B");
  console.log("✓ Respuesta tardía del chat anterior y datos mal asociados descartados");
  const beforeForeignUpdate = messageFetches.B;
  await page.evaluate(() => window.__emit("conversation.updated", { conversation: { id: "A" } }));
  await page.waitForTimeout(100);
  assert.equal(messageFetches.B, beforeForeignUpdate);
  console.log("✓ Eventos de otros chats y grupos no reinician la carga activa");
  slowA = false;
  for (const id of ["A", "C", "B", "A", "B", "C", "B"]) {
    await select(id);
    await assertThread(id);
    await assertBottom();
  }
  await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-conversation-id] img')).some(img => img.complete && img.naturalHeight > 0));
  await assertBottom();
  assert.ok(mediaLoads > 0);
  console.log("✓ Cambio repetido de chat y llegada al último mensaje con imágenes demoradas");
  await page.getByRole("textbox", { name: "Mensaje" }).count().then(async count => {
    const input = count ? page.getByRole("textbox", { name: "Mensaje" }) : page.locator("textarea").first();
    await input.fill("Respuesta\ncon varias\nlíneas\npara crecer");
  });
  await page.setViewportSize({ width: 1440, height: 720 });
  await assertBottom();
  await viewport.evaluate(el => { el.scrollTop = 0; });
  await page.waitForFunction(() => document.querySelector('[data-conversation-id]').scrollTop === 0);
  await page.waitForTimeout(100);
  await page.evaluate(m => window.__emit("message.new", { conversationId: "B", message: m }), message("B", 46));
  await page.waitForFunction(() => !!document.querySelector('[data-message-id="B-46"]'));
  assert.equal(await viewport.evaluate(el => el.scrollTop), 0);
  await page.evaluate(m => window.__emit("message.new", { conversationId: "B", message: m }), message("A", 777));
  assert.equal(await viewport.locator('[data-message-id="A-777"]').count(), 0);
  console.log("✓ Redimensionado, lectura hacia arriba y SSE aislado por conversación");
  failC = true;
  await select("C");
  await page.getByRole("alert").filter({ hasText: "No se pudieron cargar" }).waitFor();
  assert.equal(await viewport.locator("[data-message-id]").count(), 0);
  failC = false;
  await page.getByRole("button", { name: "Reintentar", exact: true }).click();
  await assertThread("C");
  await assertBottom();
  await mkdir(path.join(root, "scratch"), { recursive: true });
  await page.screenshot({ path: path.join(root, "scratch/inbox-isolation.png") });
  assert.deepEqual(pageErrors, []);
  console.log("✓ Error de carga recuperable y captura scratch/inbox-isolation.png");
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
