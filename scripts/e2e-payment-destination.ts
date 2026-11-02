/** Flujo real CRM → agente → CRM, solo con conversaciones sintéticas is_test.
 * No ejecuta Laboratorio ni llama al proveedor de IA. El transporte WhatsApp
 * queda excluido por el sandbox. Ejecutar el bundle dentro del contenedor app.
 */
import { and, eq } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { armarEvento, construirEventoOlvido, firmarCuerpo } from "@/server/brains/contract";

const db = getDb();
const target = process.env.BRAIN_DISPATCH_URL;
const key = process.env.BOT_API_KEY;
if (!target || !key) throw new Error("Falta configurar el agente de pruebas");
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function check(value: unknown, label: string) {
  if (!value) throw new Error(label);
  console.log(`OK ${label}`);
}

async function post(event: Record<string, unknown>) {
  const body = JSON.stringify(event);
  const org = event.organization as { id: string; slug?: string };
  const result = await fetch(target!, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000),
    headers: {
      "content-type": "application/json", "x-vocero-signature": firmarCuerpo(body, key!),
      "x-vocero-organization": org.slug || org.id,
      ...(event.dispatchId ? { "x-vocero-dispatch-id": String(event.dispatchId) }
        : { "x-vocero-event": "conversation.deleted" }),
    }, body,
  });
  check(result.ok, "despacho sintético aceptado");
  await result.body?.cancel();
}

async function poll<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const value = await read();
    if (done(value)) return value;
    await pause(500);
  }
  throw new Error("El agente no completó el turno sintético");
}

async function main() {
  const [org] = await db.select({ id: schema.organization.id, slug: schema.organization.slug })
    .from(schema.organization).limit(1);
  if (!org) throw new Error("La instancia no tiene organización");
  const response = await fetch("http://127.0.0.1:3000/api/bot/profile", {
    headers: { "x-api-key": key! }, redirect: "error", signal: AbortSignal.timeout(15_000),
  });
  check(response.ok, "perfil aprobado disponible");
  const profile = await response.json();
  check(profile.profile?.role === "asistente_comercial", "perfil comercial activo");
  check(typeof profile.kb === "string" && profile.kb.includes("[GUIA_DE_PROCEDIMIENTO_COMERCIAL]")
    && profile.kb.includes("[/GUIA_DE_PROCEDIMIENTO_COMERCIAL]"), "guía determinista presente antes de despachar");
  const replies: { shortcut: string; body: string }[] = profile.quickReplies ?? [];
  const saved = (shortcut: string) => {
    const matches = replies.filter((reply) => reply.shortcut.replace(/^\//, "").toLowerCase() === shortcut);
    check(matches.length === 1, `respuesta /${shortcut} configurada sin ambigüedad`);
    return matches[0]!.body.trim();
  };
  const netflix = saved("netflix"), process = saved("proceso"), payment = saved("pago");

  async function scenario(withOffer: boolean) {
    const contactId = newId("contact"), conversationId = newId("conversation");
    const identity = `bsuid:payment-test-${contactId}`;
    await db.insert(schema.contact).values({
      id: contactId, organizationId: org!.id, waIdentity: identity,
      name: "[Prueba] Pregunta por número de pago", archivedAt: new Date(),
    });
    try {
      await db.insert(schema.conversation).values({
        id: conversationId, organizationId: org!.id, contactId,
        isTest: true, aiEnabled: true, lastInboundAt: new Date(),
      });
      const conditions = and(eq(schema.conversation.id, conversationId), eq(schema.conversation.organizationId, org!.id));
      const state = () => db.select({ test: schema.conversation.isTest, ai: schema.conversation.aiEnabled,
        handoff: schema.conversation.handoffAt }).from(schema.conversation).where(conditions);
      const outgoing = () => db.select({ text: schema.message.text, ai: schema.message.aiGenerated })
        .from(schema.message).where(and(eq(schema.message.conversationId, conversationId),
          eq(schema.message.organizationId, org!.id), eq(schema.message.direction, "out")));

      async function turn(text: string, expected?: string) {
        const before = (await outgoing()).length;
        const at = new Date(), messageId = newId("message");
        await db.insert(schema.message).values({ id: messageId, organizationId: org!.id,
          conversationId, direction: "in", type: "text", text, status: "delivered", waTimestamp: at });
        await db.update(schema.conversation).set({ lastInboundAt: at }).where(conditions);
        await post(armarEvento({ dispatchId: newId("dispatch"), organization: org!,
          conversation: { id: conversationId, channel: "whatsapp", aiEnabled: true,
            windowOpen: true, windowExpiresAt: null, test: true },
          contact: { id: contactId, displayName: "[Prueba] Número de pago", identity },
          messages: [{ id: messageId, createdAt: at, type: "text", text, media: null }],
          firstMessageAt: at, lastMessageAt: at }));
        const sent = await poll(outgoing, (rows) => rows.length > before);
        check(sent.length === before + 1 && sent.every((row) => row.ai), "una sola respuesta IA guardada en sandbox");
        if (expected) check(sent.some((row) => row.text === expected), "se envió exactamente el atajo aprobado");
      }

      if (withOffer) {
        await turn("Hola buenos días");
        await turn("Netflix\nPor favor", netflix);
        await turn("Sí por favor", process);
        await turn("A qué número ?", payment);
        const [final] = await poll(state, (rows) => Boolean(rows[0]?.handoff));
        check(final?.test && !final.ai, "pago entregado y atención transferida al dueño");
        await pause(1500);
        check((await outgoing()).length === 4, "no hubo respuestas de pago duplicadas");
      } else {
        const at = new Date(), messageId = newId("message");
        await db.insert(schema.message).values({ id: messageId, organizationId: org!.id,
          conversationId, direction: "in", type: "text", text: "¿A qué número?", status: "delivered", waTimestamp: at });
        await post(armarEvento({ dispatchId: newId("dispatch"), organization: org!,
          conversation: { id: conversationId, channel: "whatsapp", aiEnabled: true,
            windowOpen: true, windowExpiresAt: null, test: true },
          contact: { id: contactId, displayName: "[Prueba] Sin oferta", identity },
          messages: [{ id: messageId, createdAt: at, type: "text", text: "¿A qué número?", media: null }],
          firstMessageAt: at, lastMessageAt: at }));
        await poll(state, (rows) => Boolean(rows[0]?.handoff));
        check((await outgoing()).length === 0, "sin oferta previa no se envían medios de pago");
      }
    } finally {
      try {
        await post(construirEventoOlvido({ eventId: `olv_${contactId}`, organization: org!,
          conversation: { id: conversationId, channel: "whatsapp" }, contact: { id: contactId, identity }, deletedAt: new Date() }));
      } finally {
        await db.delete(schema.contact).where(and(eq(schema.contact.id, contactId), eq(schema.contact.organizationId, org!.id)));
      }
    }
  }
  await scenario(true);
  await scenario(false);
  console.log("E2E completo: secuencia aprobada y silencio sin contexto; sin WhatsApp real ni Laboratorio.");
}

main().catch((error) => { console.error(error instanceof Error ? error.message : "Error en self-test"); process.exitCode = 1; })
  .finally(async () => { await getSql().end(); });
