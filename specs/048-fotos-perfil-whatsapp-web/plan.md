# Plan — Fotos de perfil de WhatsApp Web

## Diseño

1. Añadir a `contact` el ID del asset de foto y el hash de la URL observada, con
   FK `ON DELETE SET NULL`; generar la migración con Drizzle.
2. Crear un adaptador interno que valide y descargue la URL de perfil con
   redirecciones verificadas, timeout, MIME permitido y límite de 1 MiB; guardar
   el binario vía `saveMediaFile` y la fila `media_asset`.
3. Resolver contactos por identidad WhatsApp exacta (o teléfono único), siempre
   dentro de la organización. Sustituir la foto anterior solo después de guardar
   la nueva y borrar su asset anterior.
4. Al quedar lista cada sesión QR, recorrer en segundo plano chats individuales
   en lotes pequeños. Comprobar fotos nuevas al procesar mensajes entrantes y
   salientes manuales.
5. Incluir `/api/media/{assetId}` en los DTOs de conversación/contacto; usar el
   `ContactAvatar` existente con fallback de iniciales.
6. Publicar un evento SSE específico para actualizar solo el contacto afectado
   sin disparar refetches completos durante el backfill. Limpiar el asset junto
   con el contacto en el flujo de borrado existente.

## Riesgos y mitigaciones

- URL remota originada en WhatsApp: validar host HTTPS y cada redirección para
  impedir SSRF; abortar por timeout y limitar bytes/tipo.
- URLs efímeras: persistir imagen en el almacenamiento propio y detectar cambios
  por hash de URL.
- Multitenancy: cada lectura/escritura y evento lleva el `organizationId`.
- Privacidad/caída de WhatsApp: la tarea ocurre en segundo plano; fallar deja la
  foto anterior o las iniciales, nunca bloquea ingesta ni lista.
- Carga inicial: concurrencia acotada y procesamiento de perfiles fuera del
  camino crítico de `ready`.

## Complejidad constitucional

- Migración pequeña y necesaria: no se puede persistir de forma durable la foto
  usando URLs efímeras. No se agrega otra tabla porque el contacto ya puede
  apuntar al asset privado existente.
- Un evento SSE enfocado evita una llamada de bandeja por foto y mantiene el
  backfill eficiente para varias pestañas.

## Puertas

- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.
- E2E local con mock del cliente WhatsApp Web; no se enviarán mensajes ni se
  modificará una cuenta real durante la verificación.
