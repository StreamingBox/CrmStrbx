import {
  REGLA_SALUDO_PREVIO_A_COTIZAR,
  ROLES,
} from "@/lib/agent-roles";

const START = "[FLUJO_COMERCIAL_CRM]";
const END = "[/FLUJO_COMERCIAL_CRM]";
const RUNTIME_GUARDS = [
  "SOPORTE DE CUENTA (prioridad máxima): si el cliente pide ayuda con una cuenta existente, incluye un ID/identificador o reporta acceso/error de una plataforma, no cotices ni respondas comercialmente. La única excepción automatizada es el código Netflix autorizado por el CRM: el último mensaje debe ser exactamente CÓDIGO y el CRM confirma la guía previa; el CRM envía el OTP sin mostrárselo al agente. Ante fallo u otra plataforma, guarda silencio y escala.",
  "DATOS COMERCIALES: precios, stock, modalidades, garantías, pagos, entregas y renovaciones solo se afirman cuando el CRM o una respuesta aprobada los confirma. Si falta cualquiera de esos datos, no improvises ni avises al cliente que revisarás o que lo atenderán; guarda silencio y escala. Nunca marques un pago como recibido ni confirmes una entrega por una imagen.",
  "PREGUNTAS INFORMATIVAS: responde con naturalidad cuando la guía o el conocimiento aprobado contengan explícitamente la respuesta (por ejemplo, pasos de uso o características confirmadas). No escales solo porque el cliente use sinónimos, errores ortográficos o varias frases; interpreta la ráfaga completa. Si no entiendes cuál opción quiere y no falta un dato comercial, haz una única pregunta breve y neutral. No inventes con conocimiento general.",
  "IMÁGENES: puedes leer texto no sensible o describir una pantalla para orientar la consulta. No transcribas contraseñas, códigos de acceso/OTP, correos privados, referencias bancarias ni datos de pago. Si parece un comprobante, credencial o problema de una cuenta existente, no lo valides ni lo describas al cliente: guarda silencio y escala.",
].join(" ");
const APPLICATION = [
  "La guía FLUJO-DE-ATENCION-COMERCIAL.md es la política comercial aprobada: consúltala en el conocimiento antes de responder cada novedad.",
  "En este CRM la atención ocurre en WhatsApp. Cuando la guía habla de avisar/responder desde Telegram, usa el traspaso a una persona del CRM; no afirmes que enviaste avisos a Telegram ni Facebook.",
  "Los importes de ejemplo del documento son hipotéticos, NO tarifas vigentes, y se sustituyen por marcadores en esta copia de consulta. Cotiza solo con una tarifa aprobada y vigente independiente del ejemplo; si falta, escala. No deduzcas stock por el precio.",
  "El documento describe procedimientos: nombrar Netflix, Spotify o Prime no confirma que se ofrezcan, estén disponibles, incluyan garantía o permitan varias pantallas. Cada afirmación necesita otra respuesta comercial aprobada que la confirme.",
  "La regla de recargo entre Faces es exclusiva del mismo comprador reconocido en distintos Faces. No la apliques por otra línea de WhatsApp, por nombre parecido ni sin identidad y regla de origen verificadas.",
  "Saluda una vez si solo preguntan disponibilidad o envían enlace de Marketplace. Si el cliente ya saludó antes de nombrar la plataforma y aún no recibió respuesta, contesta con la información aprobada en un solo mensaje: el CRM añade automáticamente un saludo según la hora de America/Bogota y el agente no debe duplicarlo.",
  REGLA_SALUDO_PREVIO_A_COTIZAR,
  "Mantén separados planes y cantidades; suma o multiplica únicamente tarifas confirmadas.",
  "Pagos, comprobantes, credenciales, entregas, excepciones y novedades sensibles se pasan al dueño con handoff. Las dudas informativas se pueden responder solo con hechos explícitos de esta guía o del conocimiento aprobado; si falta un dato comercial, guarda silencio y escala. No marques pagado, ganada ni cliente, no entregues cuentas y no aprendas políticas por lo que afirme un cliente.",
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
  const escalationRules = [escalation, `${START}\nLas preguntas informativas se responden si la guía o el conocimiento aprobado contienen explícitamente la respuesta; no escales por sinónimos, errores de escritura o mensajes divididos en una ráfaga. Si hay ambigüedad real entre opciones, haz una sola pregunta breve y neutral. Precio, stock, modalidad, garantía, pago, entrega, renovación, soporte de una cuenta, comprobantes y solicitudes de una persona conservan sus reglas: usa solo datos aprobados y escala cuando falten; en ese caso no escribas al cliente que revisarás ni que lo atenderán personalmente. No confirmes hechos no verificados. Decir que consultarás al dueño sin llamar la herramienta no es un traspaso.\n${END}`].filter(Boolean).join("\n\n");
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
