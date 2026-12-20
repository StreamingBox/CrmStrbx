// Panel local privado para vincular los dos dispositivos de observación.
// Uso: node scripts/whatsapp-observacion-qr.mjs
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import QRCode from "qrcode";

const ejecutar = promisify(execFile);
const secreto = randomBytes(24).toString("hex");
const puerto = Number(process.env.WHATSAPP_OBSERVACION_PORT ?? 18772);
const origen = `http://127.0.0.1:${puerto}`;
const control = "/opt/strbx/experiments/whatsapp-observacion-1111/control-observacion.sh";

async function consultar(linea, accion) {
  async function remoto(operacion) {
    const { stdout } = await ejecutar("ssh", [
    "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "root@crm.strbx.com.co",
      `bash ${control} ${linea} ${operacion}`,
    ], { timeout: 15000, maxBuffer: 1024 * 1024, windowsHide: true });
    return JSON.parse(stdout);
  }
  const estado = await remoto(accion);
  const observacion = estado.state === "ready" ? await remoto("observacion") : null;
  const qrData = estado.qr ? await QRCode.toDataURL(estado.qr, { width: 320, margin: 3 }) : null;
  return {
    state: estado.state ?? null,
    phone: estado.phone ?? null,
    error: estado.error ?? null,
    qrData,
    recibidos: observacion?.mensajesObservados ?? null,
  };
}

const pagina = `<!doctype html><html lang="es"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vinculación de WhatsApp</title>
<style>body{font:16px system-ui;background:#152131;color:#e8eef8;margin:32px auto;max-width:760px;padding:0 16px}section{background:#223249;border:1px solid #47617c;border-radius:14px;padding:20px;margin:16px 0}button{background:#a6c5ef;color:#152131;border:0;border-radius:20px;padding:9px 16px;cursor:pointer}img{display:block;max-width:100%;margin:16px 0}small{color:#b8c9dd}</style>
<h1>Vincular sin Chromium</h1>
<p>Esta prueba conserva las sesiones actuales. Escanea cada QR desde el teléfono de esa línea en Dispositivos vinculados. Si WhatsApp pide retirar un dispositivo existente, detente.</p>
<section><h2>WhatsApp 2 · +57 315 248 5340</h2><p id="s2">Consultando…</p><button onclick="iniciar(2)">Generar QR</button> <button onclick="leer(2,'estado')">Actualizar</button><img id="q2" hidden></section>
<section><h2>WhatsApp 4 · +57 324 770 8187</h2><p id="s4">Consultando…</p><button onclick="iniciar(4)">Generar QR</button> <button onclick="leer(4,'estado')">Actualizar</button><img id="q4" hidden></section>
<small>La prueba todavía no envía mensajes ni modifica la bandeja. La vinculación no activa el cambio de transporte.</small>
<script>
const base=location.pathname;
const estados={disconnected:"Sin vincular",starting:"Conectando",qr:"Escanea el QR",ready:"Vinculada para observación",auth_failure:"No se pudo vincular"};
const pendientes=new Set();
async function leer(n,accion){
  if(pendientes.has(n))return;
  pendientes.add(n);
  const s=document.getElementById("s"+n), q=document.getElementById("q"+n);
  try{
    const r=await fetch(base+"/linea/"+n+"?accion="+accion,{method:accion==="conectar"?"POST":"GET",cache:"no-store"});
    if(!r.ok)throw Error();
    const d=await r.json();s.textContent=d.error||estados[d.state]||"Estado desconocido";
    if(d.recibidos!==null)s.textContent+=" · Eventos observados: "+d.recibidos;
    q.hidden=!d.qrData;if(d.qrData)q.src=d.qrData;else q.removeAttribute("src");
    s.dataset.estado=d.state;
  }catch{s.textContent="No se pudo consultar el servicio."}
  finally{pendientes.delete(n)}
}
function iniciar(n){void leer(n,"conectar")}
function actualizar(){for(const n of [2,4]){
  const estado=document.getElementById("s"+n).dataset.estado;
  if(!estado||estado==="starting"||estado==="qr")void leer(n,"estado");
}}
actualizar();setInterval(actualizar,5000);
</script></html>`;

createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  if (req.headers.host !== `127.0.0.1:${puerto}`) { res.writeHead(403).end(); return; }
  const url = new URL(req.url ?? "/", origen);
  const base = `/${secreto}`;
  if (url.pathname === base && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(pagina);
    return;
  }
  const match = new RegExp(`^${base}/linea/(2|4)$`).exec(url.pathname);
  const accion = url.searchParams.get("accion");
  if (!match || !["estado", "conectar"].includes(accion) ||
      (accion === "conectar" && (req.method !== "POST" || req.headers.origin !== origen)) ||
      (accion === "estado" && req.method !== "GET")) {
    res.writeHead(404).end(); return;
  }
  try {
    const data = await consultar(match[1], accion);
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(data));
  } catch {
    res.writeHead(503).end();
  }
}).listen(puerto, "127.0.0.1", () => console.log(`${origen}/${secreto}`));
