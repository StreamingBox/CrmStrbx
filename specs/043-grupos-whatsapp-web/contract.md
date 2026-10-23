# Contrato interno — 043 Grupos en WhatsApp Web

## ConversationDto

`contact.isGroup: boolean` indica si la fila representa un grupo de WhatsApp.
En la bandeja, `true` se incluye en Chats/Grupos y no se presenta como cliente
consecutivo. No cambia el contrato de `/api/bot/*` ni de webhooks.

## MessageDto

`senderName: string | null` contiene el nombre del participante que escribió
un mensaje entrante de grupo, si WhatsApp Web lo entregó. `text` permanece sin
prefijos ni modificaciones. El campo viaja en respuestas HTTP y eventos SSE que
usan el serializador común de mensajes; clientes previos pueden ignorarlo.

## Envío QR

El destino del grupo es el JID `@g.us` almacenado en la identidad del contacto;
se envía únicamente cuando el transporte es WhatsApp Web y la conversación
marca `contact.isGroup`. El envío usa `conversation.whatsappWebAccountId`. La
Cloud API no recibe ni consume identidades `@g.us`.
