# Módulo de códigos de Streaming Box

## Objetivo

Permitir que el operador consulte desde el CRM el código o la aprobación de
acceso asociados a una suscripción de Streaming Box, sin salir a otra página.

## Comportamiento

- El menú muestra **Códigos** junto a **Ventas** para propietarios y
  administradores cuando la integración de ventas está habilitada.
- El operador inicia sesión con una cuenta administradora de Streaming Box y
  escribe el ID numérico de la suscripción.
- El operador elige ChatGPT personal, Spotify, Netflix, Prime Video, Disney+ o
  YouTube. Netflix conserva las acciones Inicio, Aprobar y Temporal; YouTube
  consulta su código TOTP.
- El CRM llama a la API existente de Streaming Box, que valida la sesión, el
  pedido, la plataforma, el estado de la suscripción y los límites de entrega.
- El resultado se muestra en pantalla y se puede copiar. Los enlaces de
  aprobación de Netflix solo se abren si cumplen el destino seguro esperado.
- Los códigos son datos temporales: no se guardan en la base, en almacenamiento
  del navegador ni en registros del CRM.
- El CRM no envía el resultado al cliente automáticamente; el operador lo copia
  y decide cómo responder en la conversación.

## Errores visibles

Se muestran los mensajes de la API para pedidos inexistentes, plataforma
incorrecta, suscripción vencida, límites alcanzados o proveedor de códigos no
disponible. Las operaciones no se reintentan automáticamente después de un
resultado de red incierto.

Desde 1.10.72, un rechazo 401 anterior a la ejecución permite renovar la sesión
y repetir una sola consulta de código. Si la renovación falla, se ofrece login
conservando ID y plataforma. Los límites de entrega y los demás errores no se reintentan.
