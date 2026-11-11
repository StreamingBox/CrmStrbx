/** Auditoría histórica de solo lectura. --evidence incluye fragmentos depurados
 * para revisión privada; la anonimización heurística no sustituye revisión humana.
 * Sin LLM, envíos ni cambios en el CRM. */
import mysql, { type RowDataPacket } from "mysql2/promise";
import { createHash } from "node:crypto";
import { mysqlConnectionOptions } from "../src/lib/db/connection";
import { redactConversationText } from "../src/lib/conversation-redaction";

type Row = RowDataPacket;
type LineStats = {chats:Set<string>;in:number;auto:number;human:number};
type AuditSample = {case:string;line:string;date:string;currentHandoff:string|null;currentPaused:boolean;
  turns:Array<{at:string;by:string;type:string;kind:string|undefined;text:string}>};
const norm = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const caseId = (id: string) => `C${createHash("sha256").update(id).digest("hex").slice(0, 8)}`;
const dateLocal = (d: Date) => new Date(d.getTime() - 5 * 3600_000).toISOString().slice(0, 19);
const patterns: Record<string, RegExp> = {
  soporte: /\b(?:no (?:puedo|pude|me deja|funciona|sirve|abre|entra|ingresa|tengo acceso)|me saco|se (?:me )?(?:salio|bloqueo|cayo)|bloquead[oa]|contrasena incorrecta|necesito ayuda con mi cuenta|error|recuperar|recuperacion)\b/,
  codigo: /\b(?:codigo|codigos|verificacion|aprobar|hogar|estoy fuera de casa)\b/,
  renovacion: /\b(?:renovar|renovacion|reactivar|reactivacion|se (?:me )?vence|vencio|vencida|vencido|pagar el mes|cancelar el mes)\b/,
  pago_solicitud: /\b(?:nequi|daviplata|davi plata|medio de pago|medios de pago|como pago|donde (?:te )?(?:pago|mando|consigno)|a que numero|a cual numero|cuenta para pagar|llave|para pagarte)\b/,
  pago_reportado: /\b(?:ya (?:te )?(?:pague|pago|envie|consigne|transferi|gire)|ya (?:hice|realice) (?:el pago|la transferencia)|comprobante|te pague)\b/,
  precio_objecion: /\b(?:publicad[oa]|anuncio|mas barato|muy caro|descuento|rebaja|otro precio|diferente precio|antes valia|antes costaba)\b/,
  dispositivos: /\b(?:dispositivo|dispositivos|pantallas|televisor|celular|computador|tv|cuantos perfiles|varios equipos|dos equipos|2 equipos)\b/,
  garantia: /\b(?:garantia|garantizado|si (?:se )?falla|si (?:se )?cae|si no funciona|reembolso|devolucion)\b/,
  disponibilidad: /\b(?:disponible|disponibilidad|tienes|tiene|vendes|venden|manejas|manejan|hay cuentas|hay pantalla)\b/,
  entrega: /\b(?:cuanto (?:se )?(?:demora|tarda)|me (?:envias|mandas|pasas) (?:la cuenta|los datos)|no (?:me )?(?:ha llegado|han llegado)|ya pague|entrega|para cuando)\b/,
  internacional: /\b(?:pais|paises|colombia|venezuela|mexico|espana|peru|argentina|ecuador|chile|dolares|paypal|moneda)\b/,
  combo: /\b(?:combo|combos|paquete|paquetes|netflix y|disney y|prime y|netflix mas|disney mas)\b/,
  confianza: /\b(?:confiar|confianza|seguro|segura|estafa|estafador|referencia|referencias|confiable)\b/,
  contenido: /\b(?:pelicula|peliculas|serie|series|partido|partidos|futbol|deportes|canales|premium|estandar|plan basico|plan premium)\b/,
  catalogo: /\b(?:que (?:plataformas|cuentas|servicios|apps) (?:tienes|tiene|manejas|maneja)|cuales tienes|cuales manejas|catalogo|listado de precios|lista de precios)\b/,
  cantidad_duracion: /\b(?:dos|tres|cuatro|cinco|[2-9]|12)\s+(?:meses|pantallas|cuentas|perfiles|dispositivos)\b/,
};
function categories(text: string) { const n = norm(text); return Object.keys(patterns).filter(k => patterns[k]!.test(n)); }
function quote(text: string) { return /(?:valor|precio|cuesta|netflix:|disney:|prime:|total:|cop|\$)[\s\S]{0,80}(?:\d[.,]\d{3}|\d{4,})|\d[.,]\d{3}[\s\S]{0,50}(?:dias|mes|garantia)/i.test(text); }
function kind(text: string) {
  const n = norm(text);
  if (/no estamos disponibles|horario de atencion|una vez estemos conectados/.test(n)) return "ausencia";
  if (/pedido multiple|orden:\s*ord-|contrasena\s*:|password\s*:/.test(n)) return "entrega";
  if (/a nombre de|llave\s*:|paga facil|medio de pago/.test(n)) return "pago";
  if (quote(text)) return "cotizacion";
  if (/te cuento como es el proceso|realizas el pago|compartes el comprobante/.test(n)) return "proceso";
  if (/en que plataforma tienes interes/.test(n)) return "saludo";
  return "otro";
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL no configurada");
  const conn = await mysql.createConnection(mysqlConnectionOptions(process.env.DATABASE_URL, 1));
  const read = async (sql: string, params: unknown[] = []) => (await conn.query<Row[]>({ sql, values: params, timeout: 45_000 }))[0];
  try {
    await conn.query("SET time_zone = '+00:00'");
    await conn.query("SET TRANSACTION READ ONLY");
    await conn.query("START TRANSACTION WITH CONSISTENT SNAPSHOT");
    const orgs = await read("SELECT DISTINCT m.organization_id FROM member m JOIN user u ON u.id=m.user_id WHERE LOWER(u.email)=? AND m.role IN ('owner','admin')", ["cuentastrbx@gmail.com"]);
    if (orgs.length !== 1) throw new Error("No se pudo delimitar una organización propietaria única");
    const org = orgs[0]!.organization_id;
    const inventory = await read(`SELECT c.is_test,ct.is_group,ct.is_system,ct.is_reseller,ct.exclude_from_google_sync,
      COUNT(DISTINCT c.id) chats,COUNT(m.id) messages,MIN(COALESCE(m.wa_timestamp,m.created_at)) first_at,MAX(COALESCE(m.wa_timestamp,m.created_at)) last_at
      FROM conversation c JOIN contact ct ON ct.id=c.contact_id AND ct.organization_id=c.organization_id
      LEFT JOIN message m ON m.conversation_id=c.id AND m.organization_id=c.organization_id
      WHERE c.organization_id=? AND c.channel='whatsapp'
      GROUP BY c.is_test,ct.is_group,ct.is_system,ct.is_reseller,ct.exclude_from_google_sync`, [org]);
    const chats = await read(`SELECT c.id,c.contact_id,c.created_at,c.ai_enabled,c.handoff_reason,c.handoff_at,c.hidden_at,
      ct.ai_paused,ct.name,ct.archived_at,COALESCE(w.label,'Sin etiqueta') line
      FROM conversation c JOIN contact ct ON ct.id=c.contact_id AND ct.organization_id=c.organization_id
      LEFT JOIN whatsapp_web_account w ON w.id=c.whatsapp_web_account_id AND w.organization_id=c.organization_id
      WHERE c.organization_id=? AND c.channel='whatsapp' AND c.is_test=0
      AND ct.is_group=0 AND ct.is_system=0 AND ct.is_reseller=0 AND ct.exclude_from_google_sync=0
      AND NOT EXISTS (SELECT 1 FROM conversation_tag_assignment a JOIN conversation_tag t ON t.id=a.tag_id AND t.organization_id=a.organization_id
       WHERE a.conversation_id=c.id AND a.organization_id=c.organization_id AND LOWER(t.name) LIKE '%revendedor%')`, [org]);
    const chatMap = new Map(chats.map(c => [c.id, c]));
    const allRows = await read(`SELECT m.id,m.conversation_id,m.direction,m.type,m.text,m.status,m.origin,m.ai_generated,
      COALESCE(m.wa_timestamp,m.created_at) at,m.created_at,m.reply_to_message_id,m.reply_to_wa_message_id,m.media_asset_id
      FROM message m JOIN conversation c ON c.id=m.conversation_id AND c.organization_id=m.organization_id
      JOIN contact ct ON ct.id=c.contact_id AND ct.organization_id=c.organization_id
      WHERE m.organization_id=? AND c.channel='whatsapp' AND c.is_test=0
      AND ct.is_group=0 AND ct.is_system=0 AND ct.is_reseller=0 AND ct.exclude_from_google_sync=0
      AND NOT EXISTS (SELECT 1 FROM conversation_tag_assignment a JOIN conversation_tag t ON t.id=a.tag_id AND t.organization_id=a.organization_id
       WHERE a.conversation_id=c.id AND a.organization_id=c.organization_id AND LOWER(t.name) LIKE '%revendedor%')
      ORDER BY m.conversation_id,COALESCE(m.wa_timestamp,m.created_at),m.created_at,m.id`, [org]);
    let invalidDates=0, fallbackDates=0;
    const rows = allRows.filter(r => {
      if(!chatMap.has(r.conversation_id))return false;
      r.at = r.at instanceof Date ? r.at : new Date(r.at);
      if(!Number.isFinite(r.at.getTime())) {r.at=new Date(r.created_at);fallbackDates++;}
      if(!Number.isFinite(r.at.getTime())) {invalidDates++;return false;}
      return true;
    });
    rows.sort((a,b)=>a.conversation_id.localeCompare(b.conversation_id)||a.at.getTime()-b.at.getTime()||a.id.localeCompare(b.id));
    const names = new Set<string>();
    for (const c of chats) {
      const n = c.name?.trim();
      if (n && n.length > 3 && !/cliente|contacto de whatsapp|revendedor|^(?:hola|netflix|disney|prime|amazon|spotify|max|hbo|youtube)$/i.test(n)) names.add(n);
    }
    function clean(text: string) {
      if (/a nombre de|llave\s*:|paga facil/i.test(norm(text))) return "[medios de pago ocultados]";
      if (/^[A-Za-z0-9!@#$%^&*_+\-]{4,30}$/.test(text.trim()) && !/^(?:netflix|disney|prime|amazon|spotify|hbo|max|paramount|crunchyroll|youtube|nequi|daviplata|hola|gracias|perfecto|listo|bueno|numero)$/i.test(text.trim())) return "[texto aislado omitido]";
      let value = redactConversationText(text, 240);
      for (const name of names) value = value.replaceAll(name, "[persona]");
      return value.replace(/\b(?:me llamo|mi nombre es|a nombre de)\s+[^,.!?\n]{2,45}/gi,"[nombre ocultado]")
        .replace(/\b[A-Za-z0-9_!@#$%&+\-]{6,40}\b/g, (token) => /[A-Z]/.test(token) && /[a-z]/.test(token) && /\d|[A-Z].*[A-Z]/.test(token) ? "[dato omitido]" : token)
        .replace(/\b(?:id (?:de (?:la )?)?(?:cuenta|suscripcion)?|orden|pedido)\s*[:#]?\s*[\w-]{3,}/gi,"[referencia ocultada]");
    }
    const counters: Record<string, number> = {}, types: Record<string, number> = {}, states: Record<string, number> = {};
    const byLine: Record<string, LineStats> = {}, byMonth: Record<string, LineStats> = {};
    const categoryCounts: Record<string, {messages:number;chats:Set<string>}> = {};
    const byChat = new Map<string, Row[]>();
    for (const r of rows) {
      const list = byChat.get(r.conversation_id) ?? []; list.push(r); byChat.set(r.conversation_id,list);
      const actor = r.direction === "in" ? "in" : r.ai_generated ? "auto" : "human";
      counters[actor] = (counters[actor] ?? 0) + 1;
      types[r.type] = (types[r.type] ?? 0) + 1; states[r.status]=(states[r.status]??0)+1;
      const line=chatMap.get(r.conversation_id)!.line;
      const entry=byLine[line]??={chats:new Set(),in:0,auto:0,human:0}; entry.chats.add(r.conversation_id);entry[actor]++;
      const month=dateLocal(r.at).slice(0,7);const m=byMonth[month]??={chats:new Set(),in:0,auto:0,human:0};m.chats.add(r.conversation_id);m[actor]++;
      if(actor==="in") for(const k of categories(r.text??"")) { const v=categoryCounts[k]??={messages:0,chats:new Set()};v.messages++;v.chats.add(r.conversation_id); }
    }
    const samples: Record<string, AuditSample[]> = {};
    const hits: Record<string, {count:number;chats:Set<string>;recent:number}>={};
    const seen=new Set<string>();
    function hit(tag:string,conv:string,list:Row[],index:number) {
      const row=list[index]!;const h=hits[tag]??={count:0,chats:new Set(),recent:0};h.count++;h.chats.add(conv);
      if(row.at>=new Date("2026-11-09T05:00:00Z"))h.recent++;
      const sampleKey=`${tag}:${conv}`;if(seen.has(sampleKey))return;seen.add(sampleKey);
      const bucket=samples[tag]??=[]; const item={case:caseId(conv),line:chatMap.get(conv)!.line,date:dateLocal(row.at),
        currentHandoff:chatMap.get(conv)!.handoff_reason,currentPaused:!!chatMap.get(conv)!.ai_paused,
        turns:list.slice(Math.max(0,index-2),Math.min(list.length,index+5)).map(m=>({at:dateLocal(m.at),by:m.direction==="in"?"cliente":m.ai_generated?"auto":"humano",type:m.type,kind:m.direction==="out"?kind(m.text??""):undefined,text:clean(m.text??"")}))};
      bucket.push(item);bucket.sort((a,b)=>b.date.localeCompare(a.date));if(bucket.length>8)bucket.pop();
    }
    const waits: number[]=[]; const autoWaits:number[]=[];let bursts=0,missingNext=0;
    for(const [conv,list] of byChat) {
      const previousAuto=new Map<string,number>();
      for(let i=0;i<list.length;i++) {
        const r=list[i]!;const text=r.text??"";
        if(r.direction==="out"&&r.ai_generated&&["cotizacion","proceso","pago","saludo"].includes(kind(text))) {
          const k=norm(text).replace(/^(?:hola|buenos dias|buenas tardes|buenas noches)[!¡.,\s]*/g,"").replace(/\s+/g," ").trim();
          const prev=previousAuto.get(k);if(prev!==undefined&&r.at.getTime()-list[prev]!.at.getTime()<=600_000)hit("auto_repetido_10min",conv,list,i);
          previousAuto.set(k,i);
        }
        if(r.direction!=="in")continue;
        const cats=categories(text);
        for(const k of cats)hit(`tema_${k}`,conv,list,i);
        if(["audio","ptt"].includes(r.type))hit("audio_entrante",conv,list,i);
        if(!text.trim()&&r.type==="text"&&!r.media_asset_id&&!r.reply_to_message_id&&!r.reply_to_wa_message_id)hit("texto_vacio",conv,list,i);
        if(i>0&&list[i-1]!.direction==="in")continue;
        bursts++;let end=i;while(end+1<list.length&&list[end+1]!.direction==="in")end++;
        const burstText=list.slice(i,end+1).map(m=>m.text??"").join("\n");
        const substantive=list.slice(end+1).find(m=>m.direction==="out"&&!["pending","failed"].includes(m.status)&&kind(m.text??"")!=="ausencia");
        if(substantive) {
          const seconds=(substantive.at.getTime()-r.at.getTime())/1000;
          if(seconds>=0&&seconds<=86400) { waits.push(seconds);if(substantive.ai_generated)autoWaits.push(seconds); }
          if(categories(burstText).some(k=>["soporte","codigo","renovacion","pago_reportado"].includes(k))&&substantive.ai_generated&&kind(substantive.text??"")==="cotizacion"&&seconds<=300)hit("candidato_cotizacion_posventa",conv,list,end);
        } else {missingNext++;if(categories(burstText).length)hit("ultimo_turno_sin_saliente_sustantivo",conv,list,end);}
      }
    }
    const percentiles=(values:number[])=>{values.sort((a,b)=>a-b);return {n:values.length,p50_seconds:values[Math.floor(values.length*.5)]??null,p90_seconds:values[Math.floor(values.length*.9)]??null};};
    const shortReplies=await read("SELECT shortcut FROM quick_reply WHERE organization_id=? ORDER BY shortcut",[org]);
    const catalog=await read("SELECT name,shortcut,price_cop,duration_days,enabled FROM commercial_platform WHERE organization_id=? ORDER BY name",[org]);
    const learning=await read("SELECT local_date,status,eligible_conversations,analyzed_conversations,proposed_rules,error FROM conversation_learning_run WHERE organization_id=? ORDER BY local_date",[org]);
    const ruleStates=await read("SELECT status,action,COUNT(*) n FROM conversation_learning_rule WHERE organization_id=? GROUP BY status,action",[org]);
    const automation=await read("SELECT kind,reason,COUNT(*) n FROM automation_event WHERE organization_id=? GROUP BY kind,reason ORDER BY n DESC",[org]);
    const sales=await read("SELECT COUNT(*) sales,COUNT(DISTINCT conversation_id) chats,currency,SUM(total_cents) cents FROM streaming_box_sale WHERE organization_id=? GROUP BY currency",[org]);
    const reminders=await read("SELECT status,COUNT(*) n FROM sale_reminder WHERE organization_id=? GROUP BY status",[org]);
    const summary={cutoff:new Date().toISOString(),scope:"full_stored_history_individual_business_chats",inventory,
      selected:{chats:chats.length,chatsWithMessages:byChat.size,contacts:new Set(chats.map(c=>c.contact_id)).size,messages:rows.length,invalidDates,fallbackDates,
        first:rows.reduce((d,r)=>r.at<d?r.at:d,new Date()),last:rows.reduce((d,r)=>r.at>d?r.at:d,new Date(0)),...counters},
      byLine:Object.fromEntries(Object.entries(byLine).map(([k,v])=>[k,{...v,chats:v.chats.size}])),
      byMonth:Object.fromEntries(Object.entries(byMonth).map(([k,v])=>[k,{...v,chats:v.chats.size}])),
      categories:Object.fromEntries(Object.entries(categoryCounts).map(([k,v])=>[k,{...v,chats:v.chats.size}])),types,states,
      hits:Object.fromEntries(Object.entries(hits).map(([k,v])=>[k,{...v,chats:v.chats.size}])),
      responseTiming:{note:"First incoming in a consecutive burst to next successful non-away outgoing, capped at 24h; not delivery or resolution time",bursts,missingNext,all:percentiles(waits),auto:percentiles(autoWaits)},
      quickReplies:shortReplies.map(r=>r.shortcut),catalog,learning,ruleStates,automation,sales,reminders};
    await conn.rollback();
    console.log(JSON.stringify({summary,...(process.argv.includes("--evidence")?{samples}:{})}));
  } finally {await conn.end();}
}
main().catch((error: unknown)=>{
  const e=error as {code?:string;message?:string;sqlMessage?:string};
  const detail=e.code && ["ER_BAD_FIELD_ERROR","ER_PARSE_ERROR","ER_NO_SUCH_TABLE"].includes(e.code)
    ? e.sqlMessage : e.code ?? redactConversationText(e.message ?? "error de ejecución",180);
  console.error(`Auditoría no completada: ${detail}`);process.exitCode=1;
});
