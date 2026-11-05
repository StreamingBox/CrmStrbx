# Plan

1. Configuración por organización: enabled, activationId, activatedAt, resumedAt.
2. Outbox único org/activación/chat, lease y estado; sin guardar otra copia del
   contenido de las conversaciones. Siempre valida el mensaje entrante persistido.
3. Enganche antes de saludo/despacho en ingesta viva, incluidos eventos vivos
   deduplicados cuyo historial se guardó primero.
4. Gate en despacho, worker, bot/messages y sendText para impedir respuestas
   comerciales durante la ausencia y turnos anteriores al regreso. El aviso usa
   permiso interno ligado a su activación vigente; sigue restricciones de línea.
5. Control global de dos estados con lectura/persistencia autenticada y sincronización
   de pestañas al enfocar o cada 30 s cuando sean visibles, sin modificar SSE público.
6. Tests de elegibilidad, concurrencia, cancelación, pausa y UI feliz/infeliz;
   tipos/lint/build, Git y despliegue. Verificar producción sin activar la ausencia real.

Constitution Check: el aviso es automatización determinista explícitamente pedida,
como el saludo guardado; no es un nuevo cerebro. Respeta exclusiones y no usa LLM.
