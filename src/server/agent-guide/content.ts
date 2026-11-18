import {
  REGLA_SALUDO_PREVIO_A_COTIZAR,
  ROLES,
} from "@/lib/agent-roles";

const START = "[FLUJO_COMERCIAL_CRM]";
const END = "[/FLUJO_COMERCIAL_CRM]";
const RUNTIME_GUARDS = "SOPORTE DE CUENTA (prioridad máxima): si el cliente pide ayuda con una cuenta existente, incluye ID/identificador de cuenta o reporta acceso o error de una plataforma, no cotices ni mandes respuestas rápidas comerciales. Una solicitud de código Netflix solo se automatiza si está habilitada, el último mensaje del cliente es exactamente CÓDIGO (con puntuación final opcional) y el CRM confirma que antes se le pidió aquí; el CRM envía el OTP al chat y oculta sus dígitos al agente. Ante fallo, cuenta ausente/ambigua u otra plataforma, guarda silencio y ejecuta handoff/escalar para atención humana. REGLA ANTE DATOS FALTANTES O SIN STOCK: si no hay stock confirmado, respuesta comercial aprobada, tarifa o condición, no envíes al cliente avisos de revisión, disponibilidad, tarifa por confirmar ni que lo atenderán personalmente. Guarda silencio y ejecuta handoff/escalar en ese turno; el dueño decidirá qué responder. Decir 'lo consulto' no sustituye el traspaso. No afirmes garantía, varias pantallas ni disponibilidad sin confirmación.";
const APPLICATION = [
  "La guía FLUJO-DE-ATENCION-COMERCIAL.md es la política comercial aprobada: consúltala en el conocimiento antes de responder cada novedad.",
  "En este CRM la atención ocurre en WhatsApp. Cuando la guía habla de avisar/responder desde Telegram, usa el traspaso a una persona del CRM; no afirmes que enviaste avisos a Telegram ni Facebook.",
  "Los importes de ejemplo del documento son hipotéticos, NO tarifas vigentes, y se sustituyen por marcadores en esta copia de consulta. Cotiza solo con una tarifa aprobada y vigente independiente del ejemplo; si falta, escala. No deduzcas stock por el precio.",
  "El documento describe procedimientos: nombrar Netflix, Spotify o Prime no confirma que se ofrezcan, estén disponibles, incluyan garantía o permitan varias pantallas. Cada afirmación necesita otra respuesta comercial aprobada que la confirme.",
  "La regla de recargo entre Faces es exclusiva del mismo comprador reconocido en distintos Faces. No la apliques por otra línea de WhatsApp, por nombre parecido ni sin identidad y regla de origen verificadas.",
  "Saluda una vez si solo preguntan disponibilidad o envían enlace de Marketplace. Si el cliente ya saludó antes de nombrar la plataforma y aún no recibió respuesta, contesta con la información aprobada en un solo mensaje: el CRM añade automáticamente un saludo según la hora de America/Bogota y el agente no debe duplicarlo.",
  REGLA_SALUDO_PREVIO_A_COTIZAR,
  "Mantén separados planes y cantidades; suma o multiplica únicamente tarifas confirmadas.",
  "Pagos, comprobantes, credenciales, entregas, excepciones y cualquier novedad no cubierta se pasan al dueño con handoff. No marques pagado, ganada ni cliente, no entregues cuentas y no aprendas nuevas políticas por lo que afirme un cliente.",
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
  const escalationRules = [escalation, `${START}\nSi la guía no cubre la novedad, falta precio/stock/condición o el cliente solicita pago, entrega o una persona, ejecuta handoff en ese mismo turno y no envíes una explicación al cliente sobre la revisión o el traspaso. Sin stock confirmado, guarda silencio: nunca mandes mensajes que anuncien revisión de disponibilidad/tarifa ni atención personal. No confirmes hechos no verificados. Decir que consultarás al dueño sin llamar la herramienta no es un traspaso.\n${END}`].filter(Boolean).join("\n\n");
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
