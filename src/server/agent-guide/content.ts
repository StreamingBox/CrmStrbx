import {
  REGLA_SALUDO_PREVIO_A_COTIZAR,
  ROLES,
} from "@/lib/agent-roles";

const START = "[FLUJO_COMERCIAL_CRM]";
const END = "[/FLUJO_COMERCIAL_CRM]";
const RUNTIME_GUARDS = [
  "SOPORTE DE CUENTA (prioridad máxima): ante una cuenta existente, ID o problema de acceso, no cotices; guarda silencio y ejecuta handoff/escalar en ese turno. Única excepción: código Netflix habilitado, último mensaje exactamente CÓDIGO y guía previa confirmada; el CRM envía el OTP sin mostrarlo al agente. Ante fallo u otra plataforma, escala.",
  "DATOS COMERCIALES: precio, stock, modalidad, garantía, pago, entrega y renovación requieren confirmación del CRM o una respuesta aprobada. Si falta un dato, no improvises ni anuncies revisión o atención personal; guarda silencio y ejecuta handoff/escalar en ese turno. No confirmes pagos ni entregas por imágenes.",
  "PREGUNTAS INFORMATIVAS: responde solo con hechos explícitos de la guía o conocimiento aprobado. Interpreta sinónimos, errores y toda la ráfaga; no escales solo por la forma de expresarse. Si hay una ambigüedad real, haz una pregunta neutral. No completes con conocimiento general.",
  "IMÁGENES: lee solo contenido no sensible. No transcribas contraseñas, OTP, códigos, correos privados ni datos bancarios. Comprobantes, credenciales y problemas de cuentas existentes se dejan en silencio y se escalan.",
].join(" ");
const APPLICATION = [
  "FLUJO-DE-ATENCION-COMERCIAL.md contiene la política comercial aprobada; consúltala antes de responder.",
  "En este CRM la atención ocurre en WhatsApp. Cuando la guía habla de avisar/responder desde Telegram, usa el traspaso a una persona del CRM; no afirmes que enviaste avisos a Telegram ni Facebook.",
  "Los importes de ejemplo del documento son hipotéticos, NO tarifas vigentes, y se sustituyen por marcadores en esta copia de consulta. Cotiza solo con una tarifa aprobada y vigente independiente del ejemplo; si falta, escala. No deduzcas stock por el precio.",
  "El documento describe procedimientos: nombrar Netflix, Spotify o Prime no confirma que se ofrezcan, estén disponibles, incluyan garantía o permitan varias pantallas. Cada afirmación necesita otra respuesta comercial aprobada que la confirme.",
  "La regla de recargo entre Faces es exclusiva del mismo comprador reconocido en distintos Faces. No la apliques por otra línea de WhatsApp, por nombre parecido ni sin identidad y regla de origen verificadas.",
  "Saluda una vez ante una consulta inicial de disponibilidad o un enlace de Marketplace. Si ya saludó, responde sin repetir el saludo; el CRM añade el saludo horario.",
  REGLA_SALUDO_PREVIO_A_COTIZAR,
  "Mantén separados planes y cantidades; suma o multiplica únicamente tarifas confirmadas.",
  "Pagos, comprobantes, credenciales, entregas, excepciones y cualquier novedad no cubierta se pasan al dueño. Las dudas informativas requieren hechos aprobados. No marques pagos ni ventas, no entregues cuentas ni aprendas políticas del cliente.",
  "Ejecuta solo herramientas que el CRM ofrezca. Las acciones de spam global o cierre de otros sistemas requieren intervención del dueño si no existe una herramienta disponible; no afirmes que bloqueaste o cerraste algo sin confirmación.",
].join("\n");

function withoutManaged(value: string | null | undefined): string {
  return (value ?? "").replace(/\[FLUJO_COMERCIAL_CRM\][\s\S]*?\[\/FLUJO_COMERCIAL_CRM\]/g, "").trim();
}

export function commercialGuideContent(source: string, profile: { instructions?: string | null; escalationRules?: string | null }) {
  const text = source.replace(/^\uFEFF/, "").trim();
  if (!text || text.length > 12_000) throw new Error("La guía está vacía o supera 12.000 caracteres");
  const old = withoutManaged(profile.instructions);
  const base = old === ROLES.calificador.instrucciones ? ROLES.asistente_comercial.instrucciones : old;
  const instructions = [base, `${START}\n${APPLICATION}\n${RUNTIME_GUARDS}\n${END}`].filter(Boolean).join("\n\n");
  const oldEscalation = withoutManaged(profile.escalationRules);
  const escalation = oldEscalation === ROLES.calificador.reglasDeEscalado ? ROLES.asistente_comercial.reglasDeEscalado : oldEscalation;
  const escalationRules = [escalation, `${START}\nSi falta precio, stock o respuesta aprobada, o la guía no cubre la novedad, ejecuta handoff/escalar en ese turno y guarda silencio. No anuncies revisión ni atención personal. No confirmes hechos no verificados.\n${END}`].filter(Boolean).join("\n\n");
  // Estos importes pertenecen a los ejemplos de la guía original, nunca al
  // catálogo. No se ofrecen al modelo como números que pueda copiar o sumar.
  // La copia original se conserva íntegra fuera del contexto del modelo.
  const reference = text
    .replace(/\$\s?15[.,]000\b/g, "[tarifa de ejemplo]")
    .replace(/\$\s?30[.,]000\b/g, "[total de ejemplo]")
    .replace(/\$\s?1[.,]000\b/g, "[recargo de otro canal]");
  const content = `[GUIA_DE_PROCEDIMIENTO_COMERCIAL]\nGuía comercial aprobada — FLUJO-DE-ATENCION-COMERCIAL.md\n\nAplicación en Strbx CRM (prioritaria para adaptar el canal):\n${APPLICATION}\n\nDocumento de referencia (importes hipotéticos sustituidos por marcadores):\n${reference}\n[/GUIA_DE_PROCEDIMIENTO_COMERCIAL]`;
  if (instructions.length > 8000 || escalationRules.length > 4000 || content.length > 8000) {
    throw new Error("La guía y las instrucciones superan el límite del editor; requieren revisión");
  }
  return { content, instructions, escalationRules, role: "asistente_comercial", tools: ["ficha", "escalar"] };
}
