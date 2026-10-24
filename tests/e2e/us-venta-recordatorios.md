# Venta desde un chat, etapa Cliente y recordatorio

## Preparación

- CRM local con MariaDB migrada, `STREAMING_BOX_SALES=on` y
  `WA_MOCK_ENABLED=true`.
- `WHATSAPP_TRANSPORT=meta`; `META_GRAPH_BASE_URL` apunta al mock de Meta del
  CRM.
- La prueba crea un contacto ficticio con el mock local; no cobra, no usa
  Streaming Box y no envía mensajes por WhatsApp.

## Criterios de aceptación

1. Un chat individual ficticio de WhatsApp puede registrar una venta ya
   confirmada con sus IDs de pedido/suscripción y los días del plan.
2. La respuesta reporta el chat en la etapa **Cliente** y devuelve el mismo
   vencimiento calculado con la fecha calendario de Bogotá.
3. El recordatorio guarda el ID de la línea que recibió el chat. El worker se
   niega a enviarlo si la línea original se desconectó o cambió.
4. Repetir el registro por pérdida de respuesta no crea otra programación ni
   cambia las fechas.
5. Intentar reutilizar una suscripción en otro pedido responde `409` y conserva
   el registro original.
6. No se envía contenido por WhatsApp durante la prueba.
