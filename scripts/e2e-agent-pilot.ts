/**
 * Verificación contra el agente instalado, exclusivamente en sandbox.
 * Bundle con esbuild (como migrate.mjs) y ejecutar dentro del contenedor CRM:
 * el entorno ya tiene DATABASE_URL y BOT_API_KEY. Jamás imprime credenciales.
 */
import { and, eq, or } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { armarEvento, construirEventoOlvido, firmarCuerpo } from "@/server/brains/contract";
import { startRun } from "@/server/lab/runner";
import { detenerWorker } from "@/server/dispatch/worker";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const target = process.env.BRAIN_DISPATCH_URL;
const key = process.env.BOT_API_KEY;
if (!target || !key) throw new Error("Falta configurar el agente");
const crm = process.env.APP_BASE_URL?.replace(/\/$/, "");
if (!crm || new URL(crm).protocol !== "https:") throw new Error("El self-test requiere APP_BASE_URL con HTTPS");
const db = getDb();
class PilotCheckError extends Error {}
let activeRun: { id: string; organizationId: string } | null = null;

async function check(condition: unknown, label: string) {
  if (!condition) throw new PilotCheckError(label);
  console.log(`OK ${label}`);
}

async function post(event: Record<string, unknown>, invalid = false) {
  const body = JSON.stringify(event);
  return fetch(target!, { method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000),
    headers: { "content-type": "application/json", "x-vocero-signature": invalid ? "sha256=" + "0".repeat(64) : firmarCuerpo(body, key!),
      ...(event.dispatchId ? { "x-vocero-dispatch-id": String(event.dispatchId) } : { "x-vocero-event": "conversation.deleted" }),
      "x-vocero-organization": String((event.organization as { slug?: string; id: string }).slug || (event.organization as { id: string }).id) }, body });
}

async function poll<T>(read: () => Promise<T>, done: (value: T) => boolean, label: string, timeout = 95_000): Promise<T> {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await read();
      if (done(value)) return value;
    } catch {
      // Un fallo transitorio de lectura no debe abortar el runner vivo y
      // dejar una corrida sintética reteniendo el candado de la organización.
    }
    await pause(1000);
  }
  throw new PilotCheckError(`Tiempo agotado: ${label}`);
}

async function main() {
  const [org] = await db.select({ id: schema.organization.id, slug: schema.organization.slug }).from(schema.organization).limit(1);
  if (!org) throw new Error("La instancia no tiene organización");
  if (process.argv.includes("--tester-identity")) {
    const phone = process.env.AGENT_AUTO_REPLY_ALLOWLIST?.trim();
    if (!phone || !/^\d{8,15}$/.test(phone)) throw new Error("Falta un único teléfono de prueba");
    const [tester] = await db.select({ identity: schema.contact.waIdentity }).from(schema.contact).where(and(eq(schema.contact.organizationId, org.id),
      eq(schema.contact.isGroup, false), or(eq(schema.contact.phone, phone), eq(schema.contact.phone, `+${phone}`), eq(schema.contact.waIdentity, phone)))).limit(1);
    console.log(JSON.stringify({ identity: tester?.identity ?? null }));
    return;
  }
  const [savedProfile] = await db.select({ enabled: schema.agentProfile.enabled, role: schema.agentProfile.role }).from(schema.agentProfile)
    .where(eq(schema.agentProfile.organizationId, org.id)).limit(1);
  console.log(JSON.stringify({ attentionEnabled: savedProfile?.enabled ?? false, role: savedProfile?.role ?? null }));
  const profileResponse = await fetch(`${crm}/api/bot/profile`, { redirect: "error", signal: AbortSignal.timeout(15_000), headers: { "x-api-key": key! } });
  await check(profileResponse.ok, "perfil autenticado disponible");
  const profile = await profileResponse.json();
  await check(Boolean(profile.llm?.model), "modelo del CRM disponible para Nea");
  // Una llamada de herramienta real, sin ejecutar la acción del ejemplo.
  const llm = await fetch(`${crm}/api/bot/llm/chat/completions`, { method: "POST", redirect: "error", signal: AbortSignal.timeout(65_000),
    headers: { "x-api-key": key!, "content-type": "application/json" }, body: JSON.stringify({ model: profile.llm.model, max_tokens: 180,
      messages: [{ role: "user", content: "Para esta prueba llama la herramienta confirmar con estado listo." }],
      tools: [{ type: "function", function: { name: "confirmar", description: "Confirma el estado de esta prueba interna.", parameters: { type: "object", properties: { estado: { type: "string" } }, required: ["estado"] } } }],
      tool_choice: { type: "function", function: { name: "confirmar" } } }) });
  await check(llm.ok, `proveedor responde al ciclo de herramientas (HTTP ${llm.status})`);
  const completion = await llm.json();
  await check(completion.choices?.[0]?.message?.tool_calls?.[0]?.function?.name === "confirmar", "Claude devuelve llamada estructurada");
  const assistant = completion.choices[0].message;
  const toolResult = await fetch(`${crm}/api/bot/llm/chat/completions`, { method: "POST", redirect: "error", signal: AbortSignal.timeout(65_000),
    headers: { "x-api-key": key!, "content-type": "application/json" }, body: JSON.stringify({ model: profile.llm.model, max_tokens: 180,
      messages: [{ role: "user", content: "Llama a confirmar con estado listo. Después del resultado responde solo LISTO." }, assistant,
        { role: "tool", tool_call_id: assistant.tool_calls[0].id, content: '{"estado":"listo"}' }],
      tools: [{ type: "function", function: { name: "confirmar", description: "Confirma el estado de esta prueba interna.", parameters: { type: "object", properties: { estado: { type: "string" } }, required: ["estado"] } } }], tool_choice: "auto" }) });
  const finalCompletion = await toolResult.json();
  await check(toolResult.ok && finalCompletion.choices?.[0]?.message?.content?.toUpperCase().includes("LISTO"), "Claude interpreta el resultado de la herramienta y completa el turno");

  const contactId = newId("contact"), conversationId = newId("conversation");
  const identity = `bsuid:pilot-${contactId}`;
  await db.insert(schema.contact).values({ id: contactId, organizationId: org.id, waIdentity: identity, name: "[Prueba] Conexión del agente", archivedAt: new Date() });
  try {
    await db.insert(schema.conversation).values({ id: conversationId, organizationId: org.id, contactId, isTest: true, aiEnabled: true, lastInboundAt: new Date() });
    async function turn(text: string) {
      const at = new Date(), messageId = newId("message");
      await db.insert(schema.message).values({ id: messageId, organizationId: org!.id, conversationId, direction: "in", type: "text", text, status: "delivered", waTimestamp: at });
      await db.update(schema.conversation).set({ lastInboundAt: at }).where(and(eq(schema.conversation.id, conversationId), eq(schema.conversation.organizationId, org!.id)));
      return armarEvento({ dispatchId: newId("dispatch"), organization: org!, conversation: { id: conversationId, channel: "whatsapp", aiEnabled: true, windowOpen: true, windowExpiresAt: null, test: true },
        contact: { id: contactId, displayName: "[Prueba] Conexión del agente", identity }, messages: [{ id: messageId, createdAt: at, type: "text", text, media: null }], firstMessageAt: at, lastMessageAt: at });
    }
    const messages = () => db.select({ id: schema.message.id, ai: schema.message.aiGenerated }).from(schema.message).where(and(eq(schema.message.conversationId, conversationId), eq(schema.message.organizationId, org.id), eq(schema.message.direction, "out")));
    const event = await turn("Hola, buenas tardes.");
    await check([401, 403].includes((await post(event, true)).status), "firma incorrecta rechazada");
    await check((await post(event)).ok, "despacho de prueba aceptado");
    const replies = await poll(messages, (rows) => rows.length > 0, "saludo del agente");
    await check(replies.every((row) => row.ai), "respuesta real del agente guardada dentro del sandbox");
    const [greetingState] = await db.select({ aiEnabled: schema.conversation.aiEnabled, handoffAt: schema.conversation.handoffAt }).from(schema.conversation)
      .where(and(eq(schema.conversation.id, conversationId), eq(schema.conversation.organizationId, org.id)));
    await check(greetingState?.aiEnabled && !greetingState.handoffAt, "un saludo conserva la IA activa sin escalar antes de la consulta");
    const duplicate = await post(event);
    const duplicateResult = await duplicate.json();
    await check(duplicate.ok && duplicateResult.status === "ok", "reintento del despacho aceptado");
    await pause(5000);
    await check((await messages()).length === replies.length, "el reintento no duplica respuestas");
    const handoff = await turn("Quiero hablar con una persona, por favor. Necesito al dueño.");
    await check((await post(handoff)).ok, "solicitud de persona aceptada");
    const [final] = await poll(() => db.select({ isTest: schema.conversation.isTest, aiEnabled: schema.conversation.aiEnabled, handoffAt: schema.conversation.handoffAt }).from(schema.conversation)
      .where(and(eq(schema.conversation.id, conversationId), eq(schema.conversation.organizationId, org.id))), (rows) => Boolean(rows[0]?.handoffAt), "escalado a persona");
    await check(final?.isTest && !final.aiEnabled && final.handoffAt, "escalado real pausa la IA y conserva el sandbox");
  } finally {
    await post(construirEventoOlvido({ eventId: `olv_${contactId}`, organization: org, conversation: { id: conversationId, channel: "whatsapp" }, contact: { id: contactId, identity }, deletedAt: new Date() })).then((r) => r.body?.cancel()).catch(() => {});
    await db.delete(schema.contact).where(and(eq(schema.contact.id, contactId), eq(schema.contact.organizationId, org.id)));
  }

  if (process.argv.includes("--laboratory")) {
    const runId = await startRun(org.id);
    activeRun = { id: runId, organizationId: org.id };
    console.log(`Laboratorio iniciado: ${runId}`);
    const [run] = await poll(() => db.select({ status: schema.agentTestRun.status, score: schema.agentTestRun.score }).from(schema.agentTestRun)
      .where(and(eq(schema.agentTestRun.id, runId), eq(schema.agentTestRun.organizationId, org.id))), (rows) => Boolean(rows[0] && rows[0].status !== "running"), "corrida de Laboratorio", 10 * 60_000);
    const cases = await db.select({ persona: schema.agentTestCase.persona, status: schema.agentTestCase.status, verdict: schema.agentTestCase.veredicto }).from(schema.agentTestCase)
      .where(and(eq(schema.agentTestCase.runId, runId), eq(schema.agentTestCase.organizationId, org.id)));
    console.log(JSON.stringify({ runId, ...run, cases }));
    activeRun = null;
    await check(run?.status === "done" && cases.every((item) => item.status === "done"), "Laboratorio completa agente y juez");
  }
}

main().then(() => { detenerWorker(); return getSql().end(); }).then(() => process.exit(0)).catch(async (err: unknown) => {
  const cause = err && typeof err === "object" ? (err as { cause?: { code?: unknown }; code?: unknown }) : null;
  const code = cause?.cause?.code ?? cause?.code;
  console.error(err instanceof PilotCheckError ? `ERROR ${err.message}` : `ERROR en la verificación del piloto; código ${typeof code === "string" && /^[A-Z0-9_]+$/.test(code) ? code : "desconocido"}`);
  detenerWorker();
  if (activeRun) {
    await db.update(schema.agentTestRun).set({ status: "failed", error: "La comprobación del piloto se interrumpió; vuelve a ejecutar el Laboratorio.", finishedAt: new Date() })
      .where(and(eq(schema.agentTestRun.id, activeRun.id), eq(schema.agentTestRun.organizationId, activeRun.organizationId), eq(schema.agentTestRun.status, "running"))).catch(() => {});
    process.exit(1);
  }
  await getSql().end(); process.exit(1);
});
