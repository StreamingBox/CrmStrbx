# Botón manual No disponible

Fecha: 2026-11-05. Carril completo: estado y entregas persistentes.

El dueño necesita activar un aviso al descansar sin desconectar WhatsApp ni
mantener abierto el navegador. El texto solicitado es:

«En este momento no estamos disponibles. Revisa nuestro horario de atención;
una vez estemos conectados te responderemos.»

## Criterios de aceptación

- Control visible en toda la aplicación y en móvil, editable por owner/admin.
- Inicia desactivado. Activar/desactivar es una acción inmediata y persistente.
- Con el modo activo, un entrante nuevo en un chat individual elegible encola el
  aviso por su línea original. Una entrega por chat y activación; no por mensaje.
- Se aplica también a soporte/handoff: es un aviso de ausencia del dueño, no una
  reactivación del agente. Conserva las exclusiones de grupos, pruebas, revendedores,
  contactos personales y contactos con «El agente no le responde».
- Las respuestas comerciales y saludos se detienen mientras está activo, incluso
  turnos ya en vuelo. Los recordatorios programados conservan su configuración.
- La importación de historial y mensajes previos a la activación no responden.
- Al desactivar se cancelan avisos pendientes. No se reproducen turnos comerciales
  acumulados; las pausas individuales permanecen intactas.
- Reiniciar el servidor conserva el estado y la deduplicación. Una entrega incierta
  no se reenvía automáticamente; fallos previos al transporte pueden recuperarse.
- No consulta al modelo ni cambia precios, horarios o credenciales. No inventa horas
  concretas: conserva el texto solicitado por el dueño.

Constitution Check: tablas org-first, auth y rol en servidor, envío por sendText,
idempotencia durable y pruebas con transporte simulado. No agrega servicios externos.
No modifica el transporte QR ni el estado de conexión/presencia de WhatsApp.
