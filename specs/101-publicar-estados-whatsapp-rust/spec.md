# Publicar estados de WhatsApp desde el CRM

**Carril:** ligero. **Versión:** 1.11.35. **Fecha:** 2026-12-28.

## Necesidad

El administrador quiere crear estados de WhatsApp desde el CRM sin abrir el
teléfono ni Chromium. El estado debe aparecer como una publicación de la línea
seleccionada y conservar la audiencia privada que esa línea tiene configurada
en WhatsApp.

## Comportamiento

- En Ajustes → WhatsApp, el administrador selecciona una línea QR conectada y
  publica texto, foto o video. El CRM no envía el contenido como mensajes
  individuales.
- Para la audiencia «Mis contactos», el CRM usa como candidatos los contactos
  individuales con conversación real en esa línea. Excluye grupos, contactos
  personales del sistema y chats de prueba.
- Para listas permitidas, excluidas o personalizadas, el conector deriva la
  lista desde la privacidad sincronizada con el teléfono y envía la privacidad
  correspondiente al protocolo de estados.
- Si no se ha sincronizado la privacidad, no hay destinatarios compatibles o
  está activa una modalidad no soportada, la publicación falla con un aviso y
  no amplía la audiencia ni cambia los ajustes del teléfono.
- Las fotos se convierten a JPEG en el navegador. Los archivos pesan hasta
  16 MB; los videos aceptados duran hasta 90 segundos. No se guardan en el
  historial de mensajes del CRM.
- Solo owner/admin puede publicar. Las líneas desconectadas no permiten enviar.

## Fuera de alcance

- No modifica Meta, la privacidad de WhatsApp, ni la sesión o el almacenamiento
  de las líneas.
- No programa estados ni crea estados automáticamente.
- No publica GIF, audio, enlaces, ni reenvía los estados a otros canales.
