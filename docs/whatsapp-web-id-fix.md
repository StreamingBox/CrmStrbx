# Corrección de los IDs de WhatsApp Web

Carril: exento; reparación de compatibilidad del adaptador existente, sin
migraciones ni cambios de contratos.

Diagnóstico en la sesión de EC2 (21 de octubre de 2026): WhatsApp Web
2.3000.1051224291 entrega `WAWebMsgKey` con `toString()` y sin `_serialized`.
whatsapp-web.js 1.34.7 envía el mensaje, pero lo busca después con
`Msg.get(newMsgKey._serialized)`. Devuelve `undefined` y el CRM interpreta una
entrega real como fallo. Reenviar automáticamente al recibir `undefined` puede
duplicar mensajes.

El envío real de una imagen al chat propio reprodujo otro fallo antes de crear
el mensaje: `Data passed to getter must include an id property`. El modelo de
media expone `__x_id` y, al copiarlo sobre el mensaje, sustituye el ID interno.
Se excluye ese campo al preparar los datos de media. Referencia del proyecto:
https://github.com/wwebjs/whatsapp-web.js/issues/201922.

Se restaura la compatibilidad de la llave dentro del navegador de WhatsApp y se
normaliza el ID que cruza a Node. Cada acción de envío llama una sola vez a
WhatsApp. La compatibilidad se instala al conectar y antes de enviar, para cubrir
restauraciones de la sesión. Los errores de adjuntos deben conservar su causa.

Verificación requerida: regresión sin `_serialized`, idempotencia del adaptador,
una sola llamada de envío, texto e imagen al chat propio del número de prueba,
comprobación del ID devuelto y del registro único en el CRM. Los destinatarios de
prueba se limitan al número propio vinculado, con envíos separados.

Resultado verificado en EC2:

- Tipos, lint y build correctos; 1.169 pruebas unitarias aprobadas.
- Imagen original de 2.310.268 bytes enviada al chat propio; WhatsApp devolvió
  un ID completo y acuse `3` (leído).
- API del CRM: texto `200`, imagen `201`, ambos `origin=operator`, `error=null`
  y exactamente una fila por ID después de esperar los ecos.
- Interfaz real en un contexto aislado del navegador del servidor: envío de
  texto e imagen con respuestas correctas; editor y selección de adjunto vacíos
  al terminar; ningún aviso de fallo visible. Solo se usó el chat propio del
  número vinculado. La fecha de entrada del hilo de prueba se restauró al
  terminar la verificación.
- Caso inválido: multipart sin archivo devuelve `422`, sin realizar envíos.
- Imagen desplegada: `061a2a019562`; sesión QR restaurada y contenedor sano.

## Recepción de imágenes

Carril exento: reparación del adaptador de descarga. La foto entrante se recibe
en WhatsApp, pero `Message.downloadMedia()` omite `mimetype` al llamar al gestor
de descargas. El runtime lanza `InvalidMediaFileType` porque trata el JPEG como
`application/octet-stream`. La prueba sobre la foto afectada pasó al incluir
`image/jpeg`: 687.461 bytes descargados.

Se completará el MIME ausente a partir del mensaje que coincida por hash o ruta,
preservando los parámetros, errores y número de llamadas del gestor original.
Se recuperará el evento entrante que falló y se verificará imagen visible y
ausencia de duplicados. Referencia:
https://github.com/wwebjs/whatsapp-web.js/issues/201908.

La prueba real de voz detectó también llaves con sufijo nativo `_out`.
El serializador debe conservar `$1` completo en lugar de reconstruir tres
componentes. La nota de voz de prueba se pudo descargar (Opus/Ogg, 2.448 bytes)
con hash idéntico al original después de aplicar ese ajuste.

La ingesta conserva archivos pendientes cuando su metadata o descarga todavía
no están listas. Reintenta con modelos actualizados, mantiene el alcance de la
organización y actualiza el hilo por el evento existente al terminar. La ruta de
media también permite volver a intentar la descarga a través del conector QR.

Verificación final de recepción (21 de octubre de 2026):

- 1.187 pruebas unitarias aprobadas, tipos, lint y build correctos.
- Imagen recibida de Tech Oasis recuperada por su evento original: JPEG de
  687.461 bytes, hash SHA-256 correcto, un solo mensaje e imagen visible en la UI.
- Voz Opus/Ogg (2.448 bytes), video MP4 (1.719 bytes), PDF (601 bytes) y sticker
  WebP (552 bytes): pruebas reales en el chat propio, con hash correcto y
  respuesta `200` al leer sus archivos desde el CRM.
- Una nota de voz pendiente se recuperó por el conector QR después del reinicio;
  el control apareció en el hilo por SSE y se comprobó su reproducción. El video
  cargó su duración y el sticker se decodificó con 512 píxeles de ancho.
- Imagen final en EC2: `3409d7cd5d92`; sesión restaurada con el puente completo,
  sin depender de la corrección temporal de la sesión anterior.
