export const AUTOMATION_REASON_LABELS: Record<string, string> = {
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
  sent: "Respuesta automática enviada", model_handoff: "El agente solicitó atención humana",
  agent_on: "Agente general encendido", agent_off: "Agente general apagado", away_on: "No disponible activado", away_off: "El negocio volvió a estar disponible",
};
export type AutomationEventDto = { kind: string; reason: string; actorId: string | null; createdAt: string };
