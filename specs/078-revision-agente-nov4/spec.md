# Revisión incremental del agente comercial

El dueño solicita mejorar el agente con los mensajes recientes y habilitarlo
en las tres líneas conectadas. Se analiza solo el día anterior y se mantiene
el flujo determinista con precios y medios de pago de respuestas aprobadas.

## Criterios de aceptación

- Hasta tres plataformas con atajos únicos se cotizan en una sola respuesta;
  alias Amazon equivale a Prime. No se inventan totales ni descuentos.
- El historial reconoce esas ofertas, evita duplicados y permite continuar
  con proceso y pago. Las plataformas nuevas no aceptan por error la anterior.
- Soporte, posventa, renovación y reventa tienen prioridad sobre precios.
- Confirmaciones y solicitudes de pago observadas usan los atajos existentes
  solo cuando hay contexto comercial; pagos realizados pasan al dueño.
- Los mensajes con credenciales o archivos codificados se excluyen de la
  evidencia enviada a la API de aprendizaje.
- La activación global conserva pausas por chat, bloquea grupos y no reproduce
  tareas anteriores. Se verifica el estado real de las tres sesiones y la versión
  del agente en producción sin enviar mensajes reales de prueba.
