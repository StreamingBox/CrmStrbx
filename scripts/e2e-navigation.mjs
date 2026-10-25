// Componentes reales, datos ficticios y HTTP local. No requiere sesión ni WhatsApp.
import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { build } from "esbuild";
import { chromium } from "playwright";

const root = process.cwd();
const artifacts = await mkdtemp(path.join(os.tmpdir(), "crm-navigation-"));
const compiled = await build({
  stdin: { contents: `
    import React,{useEffect,useState} from "react";
    import {createRoot} from "react-dom/client";
    import {AppNav} from "@/components/app-nav";
    import {InboxClient} from "@/components/inbox/inbox-client";
    import {ContactsClient} from "@/components/contacts/contacts-client";
    import {PipelineClient} from "@/components/pipeline/pipeline-client";
    import {NavigationCacheProvider} from "@/components/navigation-cache";
    import {DEFAULT_BRANDING} from "@/lib/branding";
    document.addEventListener("click",()=>{window.__lastClickAt=Date.now()},true);
    function Fixture() {
      const [route,setRoute]=useState(location.pathname);
      const [scope,setScope]=useState(0);
      useEffect(()=>{const go=()=>setRoute(location.pathname);window.addEventListener("popstate",go);return()=>window.removeEventListener("popstate",go)},[]);
      return <><button style={{position:"fixed",top:2,right:2,zIndex:1000}} onClick={()=>setScope(s=>s+1)}>Cambiar sesión ficticia</button>
        <NavigationCacheProvider key={scope}><div className="flex h-dvh">
          <AppNav branding={DEFAULT_BRANDING} userName="Prueba" role="owner" theme="dark"/>
          <main className="min-w-0 flex-1">{route==="/contacts"?<ContactsClient googleContactsRedirectUri={null}/>:route==="/pipeline"?<PipelineClient/>:<InboxClient channels={["whatsapp"]}/>}</main>
        </div></NavigationCacheProvider></>;
    }
    createRoot(document.getElementById("root")).render(<Fixture/>);`,
    resolveDir: root, sourcefile: "navigation-fixture.tsx", loader: "tsx" },
  bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
  alias: { "@": path.join(root, "src") }, define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
  plugins: [{ name: "fixture-next", setup(builder) {
    builder.onResolve({ filter: /^next\/(navigation|link)$/ }, args => ({ path: args.path, namespace: "fixture" }));
    builder.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({ resolveDir: root, loader: "jsx", contents:
      args.path === "next/link"
        ? 'import React from "react";export default function Link({href,children,prefetch,replace,scroll,...props}){return <a href={href} {...props} onClick={e=>{e.preventDefault();history.pushState({},"",href);window.dispatchEvent(new Event("popstate"))}}>{children}</a>}'
        : 'export const useSearchParams=()=>new URLSearchParams(location.search);export const usePathname=()=>location.pathname;export const useRouter=()=>({push(href){history.pushState({},"",href);window.dispatchEvent(new Event("popstate"))},refresh(){},prefetch(){}});' }));
  } }],
});
const cssDir = path.join(root, ".next/static/css");
const styles = (await Promise.all((await readdir(cssDir)).filter(f => f.endsWith(".css")).map(f => readFile(path.join(cssDir, f), "utf8")))).join("\n");
const stages = [{ id: "stage_new", name: "Nuevo", position: 0, kind: "open" }];
const conversation = index => ({ id: `cv_${index}`, channel: "whatsapp", contact: { id: `ct_${index}`, name: `Chat ficticio ${index}`,
  phone: "573000000001", isGroup: false, clientNumber: null, isReseller: false, resellerNumber: null, countryFlag: null },
  whatsappAccount: null, stageName: "Nuevo", tags: [], aiEnabled: false, handoffAt: null, handoffReason: null,
  lastInboundAt: "2026-10-24T10:00:00Z", lastMessageAt: "2026-10-24T10:30:00Z", unreadCount: 1, windowOpen: true,
  windowRemainingMs: 86400000, windowPolicyApplies: false, humanWindow: null, composer: {media:true,structured:true}, preview: "Lista inicial", anuncio: null });
const conversations = Array.from({length:1064},(_,i)=>conversation(i));
let delay = 100;
let preview = "Lista inicial";
let activeUnread = 0;
let maxUnread = 0;
let openedStreams = 0;
let closedStreams = 0;
const requests = [];
const clients = new Set();
const server = http.createServer(async (req,res) => {
  const url = new URL(req.url,"http://localhost");
  requests.push({url:url.pathname+url.search,at:Date.now()});
  if (url.pathname==="/api/events") {
    openedStreams++;
    res.writeHead(200,{"Content-Type":"text/event-stream","Cache-Control":"no-cache"});
    res.write(": conectado\n\n");clients.add(res);
    res.on("close",()=>{clients.delete(res);closedStreams++});return;
  }
  if (url.pathname==="/fixture.js") {res.writeHead(200,{"Content-Type":"text/javascript; charset=utf-8"});res.end(compiled.outputFiles[0].contents);return;}
  if (url.pathname==="/fixture.css") {res.writeHead(200,{"Content-Type":"text/css; charset=utf-8"});res.end(styles);return;}
  if (!url.pathname.startsWith("/api/")) {res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end('<html data-theme="dark"><head><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>');return;}
  const unread = url.pathname==="/api/conversations/unread-count";
  if(unread){activeUnread++;maxUnread=Math.max(maxUnread,activeUnread);res.on("close",()=>activeUnread--);}
  let data={};
  if(unread) data={unreadCount:3};
  else if(url.pathname==="/api/conversations") data={conversations:(url.searchParams.has("ids")?[conversations[0]]:conversations).map(c=>({...c,preview})),syncedAt:new Date().toISOString()};
  else if(url.pathname==="/api/conversation-tags") data={tags:[]};
  else if(url.pathname==="/api/pipeline/stages") data={stages};
  else if(url.pathname==="/api/pipeline/board") data={stages,currency:"COP",leads:[{id:"lead_1",stageId:"stage_new",position:0,lastActivityAt:null,amountCents:null,currency:null,priority:null,contact:{...conversations[0].contact,name:"Trato ficticio"},conversationId:"cv_0"}]};
  else if(url.pathname==="/api/contacts") {
    const page=Number(url.searchParams.get("page")??1);
    data={contacts:Array.from({length:20},(_,i)=>({id:`contact_${(page-1)*20+i}`,name:`Contacto ficticio ${(page-1)*20+i}`,phone:"573000000001",clientNumber:null,isReseller:false,resellerNumber:null,countryFlag:null,isGroup:false,notes:null,stageName:"Nuevo",archivedAt:null})),total:60,page,pageCount:3};
  }
  await new Promise(resolve=>setTimeout(resolve,delay));
  if(!res.destroyed){res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(data));}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const errors=[];
page.on("pageerror",error=>errors.push(error.stack ?? error.message));
page.setDefaultTimeout(15_000);
const timings={};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function go(name){await page.getByRole("navigation",{name:"Secciones"}).getByRole("link",{name,exact:true}).click();}
try {
  await page.goto(`${base}/inbox`);
  await page.getByText("Chat ficticio 0",{exact:true}).waitFor();
  const list = page.getByRole("list",{name:"Conversaciones",exact:true});
  assert(await list.locator("[data-conversation-id]").count()<=80,"La primera pantalla no dibuja los 1.064 chats");
  await list.evaluate(element=>element.parentElement.scrollTo({top:element.parentElement.scrollHeight}));
  await page.waitForFunction(()=>document.querySelectorAll("[data-conversation-id]").length>=80);
  await page.getByPlaceholder("Buscar por nombre o teléfono…").fill("Chat ficticio 1063");
  await page.getByText("Chat ficticio 1063",{exact:true}).waitFor();
  await page.getByPlaceholder("Buscar por nombre o teléfono…").fill("");
  await page.getByText("Chat ficticio 0",{exact:true}).waitFor();
  assert.equal(clients.size,1,"Menú y Bandeja deben compartir SSE");
  for(let i=0;i<60;i++)for(const client of clients)client.write(`event: conversation.updated\ndata: ${JSON.stringify({conversation:conversations[0]})}\n\n`);
  await pause(700);
  assert.equal(requests.filter(r=>r.url==="/api/conversations").length,1,"El contador no descarga todas las conversaciones");
  assert.equal(maxUnread,1,"El contador no solapa consultas");
  assert(requests.filter(r=>r.url==="/api/conversations/unread-count").length<=3,"La ráfaga debe agruparse");

  await go("Contactos");
  await page.getByText("Contacto ficticio 0",{exact:true}).waitFor();
  timings.contactsRequestMs=requests.find(r=>r.url.startsWith("/api/contacts?")).at-await page.evaluate(()=>window.__lastClickAt);
  assert(timings.contactsRequestMs<250,"Abrir Contactos no debe esperar el debounce de búsqueda");
  await page.getByRole("button",{name:"Siguiente",exact:true}).click();
  await page.getByText("Contacto ficticio 20",{exact:true}).waitFor();
  timings.pageRequestMs=requests.find(r=>r.url.startsWith("/api/contacts?")&&r.url.includes("page=2")).at-await page.evaluate(()=>window.__lastClickAt);
  assert(timings.pageRequestMs<250,"Paginar no espera el debounce");

  delay=1500;preview="Lista actualizada";
  await go("Bandeja 3");
  await page.getByText("Chat ficticio 0",{exact:true}).waitFor();
  timings.returnInboxMs=await page.evaluate(()=>Date.now()-window.__lastClickAt);
  assert(timings.returnInboxMs<900,"La copia del inbox aparece antes que la API demorada");
  await page.getByText("Lista actualizada",{exact:true}).first().waitFor();
  await go("Contactos");
  await page.getByText("Contacto ficticio 20",{exact:true}).waitFor();
  timings.returnContactsMs=await page.evaluate(()=>Date.now()-window.__lastClickAt);
  assert(timings.returnContactsMs<900,"Se conserva página y lista al volver");
  await pause(1700);

  delay=100;
  await go("Pipeline");
  await page.getByText("Trato ficticio",{exact:true}).waitFor();
  await go("Contactos");
  await page.getByText("Contacto ficticio 20",{exact:true}).waitFor();
  delay=1500;
  await go("Pipeline");
  await page.getByText("Trato ficticio",{exact:true}).waitFor();
  timings.returnPipelineMs=await page.evaluate(()=>Date.now()-window.__lastClickAt);
  assert(timings.returnPipelineMs<900,"El tablero vuelve sin esperar la API");
  await pause(1700);
  await go("Contactos");
  await page.getByText("Contacto ficticio 20",{exact:true}).waitFor();
  await pause(1700);
  await page.getByRole("button",{name:"Cambiar sesión ficticia"}).click();
  assert.equal(await page.getByText("Contacto ficticio 20",{exact:true}).count(),0,"Otra sesión no recibe las copias anteriores");
  await page.getByText("Contacto ficticio 0",{exact:true}).waitFor();
  assert.equal(clients.size,1);
  assert.equal(openedStreams,2);
  assert.equal(closedStreams,1);
  assert.deepEqual(errors,[]);
  await page.screenshot({path:path.join(artifacts,"contacts.png")});
  console.log(JSON.stringify({ok:true,conversations:1064,burstEvents:60,apiDelayDuringReturnMs:1500,...timings,sharedStreams:clients.size,maxConcurrentUnread:maxUnread,sessionIsolation:true,artifacts}));
} catch(error) {
  await page.screenshot({path:path.join(artifacts,"failure.png")});
  console.error(JSON.stringify({errors,timings,recentRequests:requests.slice(-12),text:(await page.locator("body").innerText()).slice(0,800),artifacts}));
  const line = errors[0]?.match(/fixture\.js:(\d+)/)?.[1];
  if(line) console.error(compiled.outputFiles[0].text.split("\n").slice(Number(line)-3,Number(line)+1).join("\n"));
  throw error;
} finally {
  for(const client of clients)client.end();
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
