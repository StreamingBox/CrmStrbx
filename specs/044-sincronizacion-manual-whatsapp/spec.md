# Sincronización manual del historial de WhatsApp

## Propósito

Permitir que una persona con sesión activa en el CRM recupere mensajes recientes
de WhatsApp Web que no hayan llegado a la Bandeja mientras el proceso estaba
desconectado o retrasado.

## Comportamiento

- La Bandeja ofrece una acción visible para iniciar la revisión y muestra el
  progreso y el resultado.
- El servidor recorre las sesiones QR listas de la organización y consulta los
  últimos 20 mensajes de cada chat, incluidos los grupos.
- La ingesta es idempotente: mensajes ya presentes no se duplican.
- La revisión histórica no genera alertas de mensaje nuevo, no despacha mensajes
  al agente, no modifica el estado de atención manual y no altera el contador de
  no leídos. Al finalizar, se restaura el contador exacto informado por
  WhatsApp.
- Al terminar, la Bandeja y el hilo actualmente abierto vuelven a consultar los
  datos del servidor.
- Sin transporte WhatsApp Web o sin una sesión QR lista, la API devuelve un
  conflicto con un mensaje accionable; no se inicia trabajo parcial.
- El estado del trabajo se consulta únicamente dentro de la organización de la
  sesión autenticada. No se persiste y se reinicia si se reinicia el proceso.

## Límites

Esta acción es una recuperación puntual de los últimos 20 mensajes por chat; no
reemplaza la recepción en tiempo real ni promete recuperar el historial completo
de WhatsApp.
