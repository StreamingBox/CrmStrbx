# Publicar estados de WhatsApp desde el CRM

**Carril:** ligero. **Versión:** 1.11.36. **Fecha:** 2026-12-28.

## Necesidad

El administrador quiere crear estados de WhatsApp desde el CRM sin abrir el
teléfono ni Chromium. El estado debe aparecer como una publicación de la línea
seleccionada y conservar la audiencia privada que esa línea tiene configurada
en WhatsApp.

## Comportamiento

- En Ajustes → WhatsApp, el administrador selecciona una o varias líneas QR
  conectadas y publica texto, foto o video desde todas en una sola acción. Las
  líneas conectadas aparecen seleccionadas por defecto; se pueden desmarcar.
  El CRM no envía el contenido como mensajes individuales.
- Se admiten las sesiones WhatsApp Web y WhatsApp-Rust. Web delega la audiencia
  en la privacidad configurada dentro de esa sesión. Rust deriva candidatos de
  chats individuales del CRM y aplica la privacidad sincronizada con WhatsApp.
- Cada línea devuelve su propio resultado. Si un lote publica solo en algunas,
  quedan seleccionadas únicamente las que no confirmaron, para reducir el
  riesgo de volver a publicar donde sí funcionó.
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
- Solo owner/admin puede publicar. Las líneas desconectadas y las líneas Rust
  sin un servicio configurado no permiten enviar.

## Fuera de alcance

- No modifica Meta, la privacidad de WhatsApp, ni la sesión o el almacenamiento
  de las líneas.
- No programa estados ni crea estados automáticamente.
- No publica GIF, audio, enlaces, ni reenvía los estados a otros canales.
