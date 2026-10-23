# Contrato SSE — actualización de mensajes (053)

`GET /api/events` emite un nuevo evento autenticado y acotado a la organización:

```text
event: message.updated
data: {"conversationId":"cv_…","message":{…MessageDto}}
```

Se publica después del commit cuando el operador o el cliente WhatsApp Web
actualiza un mensaje existente. El DTO contiene el texto vigente, `editedAt` y
los campos `replyTo*` definidos en el modelo de datos. No crea una segunda
burbuja ni cambia la identidad de mensaje.

El receptor parchea el mensaje con el mismo `id` en la conversación visible y
el catch-up por `GET /api/conversations/{id}/messages` permanece como fuente de
recuperación si SSE se desconecta. Eventos duplicados son seguros.
