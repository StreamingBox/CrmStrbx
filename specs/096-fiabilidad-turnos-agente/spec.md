# Fiabilidad de respuestas del agente

## Objetivo

Detectar turnos que el agente aceptó pero no contestó, evitar repetir mensajes
ya procesados y dejar el chat claramente en manos del equipo si los reintentos
no resuelven el turno.

## Reglas

1. Tras la aceptación del despacho, el CRM programa una revisión persistente a
   los 10 minutos. Solo revisa la última entrada del chat y correlaciona la
   respuesta con el `dispatchId` original o sus reintentos.
2. Si la IA continúa habilitada, el chat no está en atención humana y no existe
   otro turno pendiente o más reciente, el agente reevalúa el historial hasta
   dos veces, con 10 minutos entre revisiones.
3. La re-evaluación automática lleva `watchdogRetry: true`. `replay: true`
   conserva su significado actual: una persona devolvió el control a la IA.
   El agente no vuelve a guardar el entrante ya persistido.
4. Después de dos intentos fallidos, el CRM pausa la IA con motivo
   `sin_respuesta`, registra el evento y emite el aviso de atención humana. Si
   se cerró la ventana de respuesta del canal, usa el motivo `ventana`.
5. Se cancela la revisión si hubo respuesta correlacionada, intervención
   humana, nuevo entrante/turno, pausa, handoff, cierre breve sin pregunta
   pendiente o cualquier otra condición que deshabilite la IA.
6. Los mensajes humanos recientes se adjuntan al contexto del siguiente turno
   para evitar que el agente contradiga lo que el equipo ya comunicó. Se limita
   a ocho mensajes de operador/equipo, se redacta información sensible y se
   excluyen automatizaciones y plantillas.
7. Los recordatorios y otras salidas automáticas no cuentan como respuesta
   humana para el aprendizaje de conversaciones.

## Configuración

`AGENT_COALESCE_MS` mantiene la espera normal (6 segundos por defecto).
`AGENT_COALESCE_LARGO_MS` establece la espera ampliada (8 segundos por
defecto) para adjuntos, enlaces/Marketplace, saludos y mensajes de hasta tres
palabras. Ambos valores pueden cambiarse sin migrar la base.

## Datos y compatibilidad

La migración `0028_reliable_agent_turns` añade la correlación de mensajes y el
estado persistente del watchdog. Los turnos antiguos quedan inactivos por el
valor inicial `cancelled`; solo turnos creados por CRM 1.11.0 abren vigilancia.
Los campos nuevos del despacho son aditivos y no cambian la forma de los
despachos ordinarios.

## Criterios de aceptación

- Una respuesta enviada por el despacho original cancela los reintentos.
- Un timeout sin respuesta reintenta dos veces con el mismo mensaje, sin
  duplicarlo en el historial ni confundirlo con una reactivación manual.
- Un tercer timeout pasa el chat a humano y genera un aviso SSE breve.
- Un mensaje humano posterior aparece en el próximo contexto del agente.
- Recordatorios automáticos no aparecen como evidencia humana en el análisis.
- Los flujos de ventas y renovaciones reanudables de 1.10.149 siguen usando la
  clave idempotente de CRM y proveedor antes de enviar o registrar el resultado.

## Versión

CRM `1.11.0`, agente `2.0.2-strbx-commercial.21`, 2026-12-11.
