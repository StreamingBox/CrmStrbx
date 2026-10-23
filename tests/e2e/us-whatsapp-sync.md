# E2E — Sincronización manual de WhatsApp Web

La prueba requiere una instancia de staging con `WHATSAPP_TRANSPORT=web`, una
sesión QR conectada y una cuenta de prueba de WhatsApp. No debe ejecutarse con
conversaciones reales de clientes.

## Recuperación de mensajes

1. Conectar una cuenta QR y esperar a que Ajustes → WhatsApp la muestre lista.
2. Enviar mensajes entrantes y salientes de prueba; registrar el último mensaje
   y los no leídos de un chat individual y de un grupo.
3. Usar el botón de sincronización de la cabecera de la Bandeja.
4. Confirmar que el progreso muestra chats procesados y mensajes revisados, y
   que al terminar aparecen los mensajes que faltaban en ambos hilos.
5. Volver a ejecutar la sincronización: no se duplican mensajes ni contactos.
6. Confirmar que el contador de no leídos coincide con WhatsApp, no suena una
   alerta por los mensajes históricos y no se dispara el agente.
7. Enviar un mensaje nuevo después de completar la revisión: el flujo normal
   en tiempo real continúa funcionando.

## Errores y aislamiento

8. Sin sesión autenticada, `GET` y `POST /api/whatsapp-web/sync` responden 401.
9. Sin una sesión QR lista, `POST` responde 409 `whatsapp_web_not_ready` y la
   Bandeja muestra el error sin quedar bloqueada.
10. Con dos organizaciones de prueba, una no puede consultar el avance ni
    iniciar o leer el trabajo de la otra.
11. Desconectar una sesión durante la revisión: el trabajo informa incidencias,
    conserva los datos ya importados y la Bandeja sigue utilizable.
