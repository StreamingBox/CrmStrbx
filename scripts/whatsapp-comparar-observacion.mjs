// Compara huellas de eventos observados con mensajes ya guardados, sin mostrar contenido.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import mysql from "mysql2/promise";

const ejecutar = promisify(execFile);
const control = "/opt/strbx/experiments/whatsapp-observacion-1111/control-observacion.sh";
async function remoto(comando) {
  const { stdout } = await ejecutar("ssh", [
    "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "root@crm.strbx.com.co", comando,
  ], { timeout: 30000, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
  return stdout.trim();
}
const huella = (id) => createHash("sha256").update(id).digest("hex");
function extraerId(valor) {
  return /^web:[^:]+:(?:true|false)_[^_]+_([A-Za-z0-9-]+)(?:_.*)?$/.exec(valor ?? "")?.[1] ?? null;
}

let conexion;
try {
  const url = await remoto("docker exec strbx-crm-app-1 printenv DATABASE_URL");
  conexion = await mysql.createConnection(url);
  for (const [linea, cuenta] of [
    [2, "waweb_0uglu2c231kfoem3gvgz"],
    [4, "waweb_o65tfyde442l18exdup7"],
  ]) {
    const estado = JSON.parse(await remoto(`bash ${control} ${linea} observacion`));
    const eventos = JSON.parse(await remoto(`bash ${control} ${linea} auditoria`));
    const [filas] = await conexion.query(
      `SELECT m.wa_message_id, m.direction, c.is_group, m.type
       FROM conversation v JOIN message m ON m.conversation_id=v.id AND m.organization_id=v.organization_id
       JOIN contact c ON c.id=v.contact_id AND c.organization_id=v.organization_id
       WHERE v.whatsapp_web_account_id=? AND m.created_at >= FROM_UNIXTIME(?)
         AND v.organization_id=(SELECT organization_id FROM whatsapp_web_account WHERE id=?)
         AND m.wa_message_id IS NOT NULL LIMIT 50000`, [cuenta, estado.inicio, cuenta]
    );
    const guardados = new Set();
    for (const fila of filas) {
      const id = extraerId(fila.wa_message_id);
      if (id) guardados.add(`${huella(id)}:${fila.direction === "out"}:${Boolean(fila.is_group)}`);
    }
    const observados = new Set(eventos.map((evento) => `${evento.huella}:${evento.propio}:${evento.grupo}`));
    const resumen = {};
    for (const evento of eventos) {
      const categoria = `${evento.grupo ? "grupo" : "individual"} / ${evento.propio ? "propio" : "entrante"} / ${evento.tipo}`;
      const cuentaCategoria = resumen[categoria] ??= { observados: 0, coinciden: 0 };
      cuentaCategoria.observados++;
      if (guardados.has(`${evento.huella}:${evento.propio}:${evento.grupo}`)) cuentaCategoria.coinciden++;
    }
    const faltantes = {};
    for (const fila of filas) {
      const id = extraerId(fila.wa_message_id);
      if (!id || observados.has(`${huella(id)}:${fila.direction === "out"}:${Boolean(fila.is_group)}`)) continue;
      const categoria = `${fila.is_group ? "grupo" : "individual"} / ${fila.direction === "out" ? "propio" : "entrante"} / ${fila.type}`;
      faltantes[categoria] = (faltantes[categoria] ?? 0) + 1;
    }
    console.log(JSON.stringify({ linea, registradosPorCrm: guardados.size, eventos: eventos.length,
      auditoriaCompleta: estado.mensajesObservados <= 2000 && eventos.length >= estado.mensajesObservados,
      resumen, faltantes }));
  }
} catch {
  console.error("No se pudo completar la comparación de observación.");
  process.exitCode = 1;
} finally {
  await conexion?.end();
}
