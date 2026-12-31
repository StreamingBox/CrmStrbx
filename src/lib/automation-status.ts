export const AUTOMATION_REASON_LABELS: Record<string, string> = {
  account_support: "Soporte de cuenta",
  renewal_request: "Solicitud de renovación",
  stock_unconfirmed: "Stock sin confirmar",
  netflix_guide: "Guía de Netflix autorizada para este chat",
  netflix_guide_used: "Autorización de la guía de Netflix utilizada",
  netflix_code_requesting: "Irene está consultando el código de Netflix",
  netflix_code_sent: "Código de Netflix enviado al chat",
  netflix_code_failed: "No se pudo entregar el código de Netflix; requiere revisión",
  netflix_code_review: "Código de Netflix requiere revisión",
  policy_silent: "El turno se evaluó sin emitir otra respuesta (espera o repetición)",
  policy_reply: "El agente seleccionó una respuesta aprobada",
  policy_handoff: "La regla requiere atención humana",
  queued: "Turno puesto en cola", group: "Los grupos se atienden manualmente",
  excluded: "Contacto personal, de sistema, revendedor o excluido de IA",
  chat_paused: "La IA está pausada en este chat", handoff: "El chat está en atención humana",
  agent_disabled: "El interruptor general del agente está apagado", brain_unavailable: "El agente no está configurado",
  line_paused: "Automatizaciones detenidas en esta línea", away: "Modo No disponible activo",
  before_return: "Pendiente anterior al regreso; requiere retomarlo", outside_allowlist: "Fuera de los contactos permitidos",
  resumed: "El operador retomó el chat con IA", paused: "El operador pausó la IA", support: "El operador pasó el chat a soporte",
  human_reply: "Intervención humana; se invalidaron los turnos anteriores", stale_turn: "Respuesta descartada por cambio de control o intervención humana",
  inbound_auto_resumed: "Irene se reactivó con el nuevo mensaje del cliente",
  watchdog_retry: "El CRM pidió al agente revisar de nuevo el mensaje sin respuesta",
  watchdog_handoff: "El agente no respondió tras los reintentos; requiere atención humana",
  sent: "Respuesta automática enviada", model_handoff: "El agente solicitó atención humana",
  agent_on: "Agente general encendido", agent_off: "Agente general apagado", away_on: "No disponible activado", away_off: "El negocio volvió a estar disponible",
};

export const MODEL_HANDOFF_DETAILS = [
  "account_support", "renewal", "payment", "stock", "unsupported_plan",
  "image_review", "ambiguous", "unconfirmed_offer", "customer_request",
  "provider_error", "outside_window", "hostility", "no_response", "unclassified",
] as const;
export type ModelHandoffDetail = (typeof MODEL_HANDOFF_DETAILS)[number];

export const ATTENTION_REASON_LABELS: Record<ModelHandoffDetail, string> = {
  account_support: "Necesita soporte de cuenta",
  renewal: "Solicitó renovar una cuenta",
  payment: "Pago o comprobante requiere validación",
  stock: "Falta stock confirmado",
  unsupported_plan: "Plan no ofrecido o fuera del catálogo",
  image_review: "La imagen requiere revisión",
  ambiguous: "Falta aclarar qué opción quiere",
  unconfirmed_offer: "Falta precio o respuesta comercial aprobada",
  customer_request: "El cliente pidió hablar con una persona",
  provider_error: "Falló el proveedor del agente",
  no_response: "El agente no respondió tras los reintentos",
  outside_window: "Fuera de la ventana de respuesta",
  hostility: "La conversación requiere atención especial",
  unclassified: "El agente no pudo resolver la solicitud con seguridad",
};

export function automationReasonLabel(reason: string): string {
  const detail = /^model_handoff:([a-z_]+)$/.exec(reason)?.[1];
  if (detail && (MODEL_HANDOFF_DETAILS as readonly string[]).includes(detail)) {
    return `El agente escaló: ${ATTENTION_REASON_LABELS[detail as ModelHandoffDetail]}`;
  }
  return AUTOMATION_REASON_LABELS[reason] ?? reason;
}

export type AutomationEventDto = { kind: string; reason: string; actorId: string | null; createdAt: string };
export type NetflixCodeRequestDto = { status: "requesting" | "sent" | "failed" | "stalled"; createdAt: string };

export function netflixCodeRequestStatusText(request: NetflixCodeRequestDto): string {
  switch (request.status) {
    case "requesting": return "Irene está consultando el código de Netflix con Streaming Box. Todavía no se ha enviado al cliente.";
    case "sent": return "Código de Netflix enviado al chat.";
    case "failed": return "No se pudo entregar el código de Netflix. Este chat requiere revisión.";
    case "stalled": return "La consulta lleva más de 2 minutos sin confirmar el envío. No cuentes con que el código llegó; revisa este chat.";
  }
}
