# 048 — Fotos de perfil en conversaciones de WhatsApp Web

**Carril:** ciclo completo (toca el modelo de datos y el DTO local de la bandeja).

## Problema

La bandeja muestra iniciales incluso cuando WhatsApp Web sí tiene una foto de
perfil para ese cliente. El operador pierde una referencia visual que ya conoce
de WhatsApp.

## Comportamiento observable

- En la bandeja, la cabecera y la ficha del contacto, un chat individual de
  WhatsApp Web muestra la foto de perfil que WhatsApp permite consultar.
- Las fotos existentes se consultan en segundo plano cuando una sesión QR queda
  lista; las conversaciones continúan funcionando mientras se cargan.
- Al llegar un mensaje individual, se vuelve a comprobar la foto y se actualiza
  si cambió.
- Si WhatsApp no entrega una foto, la descarga falla o el medio ya no está
  disponible, se muestran las iniciales existentes sin bloquear la conversación.
- Las fotos se guardan en el almacenamiento privado que ya utiliza el CRM y se
  sirven únicamente por la ruta de medios autenticada y aislada por organización;
  el navegador nunca recibe la URL privada de WhatsApp.
- La carga de una foto nueva actualiza las vistas abiertas sin recargar ni volver
  a consultar toda la bandeja.

## Decisiones y límites

- Solo se cargan perfiles de chats individuales vinculados por WhatsApp Web.
  Fotos de grupos y fotos de Cloud API quedan fuera de este cambio.
- Se conserva una sola foto actual por contacto. Los grupos y las fotos de
  clientes no disponibles siguen usando iniciales.
- No se agrega un servicio externo, una dependencia ni un nuevo almacenamiento:
  se reutiliza `whatsapp-web.js`, `media_asset` y el almacenamiento multimedia
  privado actual.
- La descarga solo acepta HTTPS de dominios `*.whatsapp.net`, redirecciones
  dentro del mismo dominio y formatos JPEG, PNG o WebP con un límite de 1 MiB.

## Verificación

- Pruebas unitarias: URL segura, redirecciones, MIME y límite de bytes.
- Puertas técnicas: typecheck, lint, tests y build.
- E2E: comprobar la foto en la interfaz, el respaldo por iniciales y la
  actualización en vivo con una foto cargada desde el adaptador de WhatsApp Web.

## Revisión constitucional

- Principios I/III: media privada, ruta autenticada y consultas acotadas por
  `organization_id`.
- Principios II/V: sin nueva dependencia runtime; se ejecutan pruebas y puertas
  de calidad.
- Principios VI/IX: se define el ciclo completo antes de implementar y se prevé
  una verificación de cara al operador.
