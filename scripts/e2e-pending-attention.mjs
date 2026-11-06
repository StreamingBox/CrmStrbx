// Interfaz real y HTTP simulado: no lee clientes ni envía mensajes reales.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";
import { chromium } from "playwright";
const root = process.cwd(), out = path.join(root, ".tmp/pending-e2e"); await mkdir(out, { recursive: true });
await build({ stdin: { loader: "tsx", resolveDir: root, contents: `import React from"react";import{createRoot}from"react-dom/client";import{PendingAttention}from"${path.join(root,"src/components/inbox/pending-attention").replaceAll("\\","/")}";createRoot(document.getElementById("root")).render(<main style={{padding:12}}><PendingAttention onSelect={id=>document.title="selected:"+id}/></main>);` }, bundle: true, platform: "browser", jsx: "automatic", outfile: path.join(out,"app.js"), alias:{"@":path.join(root,"src")}, define:{"process.env.NODE_ENV":'"production"',"process.env":"{}"} });
await writeFile(path.join(out,"app.css"),(await postcss([tailwindcss,autoprefixer]).process(await readFile("src/app/globals.css","utf8"),{from:"src/app/globals.css"})).css);
let mode="normal", writes=0;
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,"http://localhost");
 if(url.pathname==="/api/conversations/pending-attention"){
  if(req.method!=="GET")writes++;
  if(mode==="hang")return;
  res.setHeader("content-type","application/json");
  if(mode==="error"){res.statusCode=500;return res.end('{}');}
  const p=Number(url.searchParams.get("page")||1),total=mode==="empty"?0:22;
  const items=Array.from({length:total},(_,i)=>({conversationId:"cv_"+i,name:i===0?"Contacto de prueba con nombre suficientemente largo para comprobar el ancho móvil":"Contacto "+i,line:"WhatsApp 2",receivedAt:"2026-11-06T12:00:00Z",reason:i===0?"codigo":i===1?"soporte":"venta",preview:"Consulta pendiente de atención",afterAway:i===0})).slice((p-1)*20,p*20);
  return res.end(JSON.stringify({items,total,page:p,pages:Math.max(1,Math.ceil(total/20))}));
 }
 if(["/app.js","/app.css"].includes(url.pathname)){res.setHeader("content-type",url.pathname.endsWith("js")?"text/javascript":"text/css");return res.end(await readFile(path.join(out,url.pathname.slice(1))));}
 res.setHeader("content-type","text/html");res.end('<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>');
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser=await chromium.launch({headless:true}),page=await browser.newPage({viewport:{width:1280,height:800}}); page.setDefaultTimeout(15000);
const errors=[];page.on("pageerror",e=>errors.push(e.message));
const trigger=()=>page.getByRole("button",{name:"Ver pendientes de atención",exact:true});const panel=()=>page.getByRole("dialog",{name:"Pendientes de atención",exact:true});
try{
 await page.goto(`http://127.0.0.1:${server.address().port}`);await trigger().click();
 await page.getByText("22 pendientes · Página 1 de 2").waitFor();assert.equal(await panel().locator("li").count(),20);
 await page.getByRole("button",{name:"Siguiente",exact:true}).click();await page.getByText("22 pendientes · Página 2 de 2").waitFor();assert.equal(await panel().locator("li").count(),2);
 await page.getByRole("button",{name:"Anterior",exact:true}).click();await page.getByText("22 pendientes · Página 1 de 2").waitFor();
 await page.screenshot({path:path.join(out,"desktop.png"),fullPage:true});
 await page.keyboard.press("Escape");await panel().waitFor({state:"hidden"});assert(await trigger().evaluate(el=>el===document.activeElement));
 await page.setViewportSize({width:360,height:780});await trigger().click();await page.getByText("22 pendientes · Página 1 de 2").waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.screenshot({path:path.join(out,"mobile.png"),fullPage:true});
 await panel().locator("li button").first().click();assert.equal(await page.title(),"selected:cv_0");await panel().waitFor({state:"hidden"});
 mode="error";await trigger().click();await page.getByRole("alert").waitFor();mode="normal";await page.getByRole("button",{name:"Reintentar",exact:true}).click();await page.getByText("22 pendientes · Página 1 de 2").waitFor();
 mode="empty";await page.getByRole("button",{name:"Actualizar pendientes",exact:true}).click();await page.getByText("No hay conversaciones pendientes de atención.").waitFor();
 mode="hang";await page.getByRole("button",{name:"Actualizar pendientes",exact:true}).click();await page.getByRole("alert").waitFor();
 assert.equal(writes,0);assert.deepEqual(errors,[]);
 console.log("Pendientes UI: 20 por página, navegación, selección, móvil, Escape/foco, error/reintento, vacío y timeout: OK. Sin escrituras ni mensajes reales.");
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
