# Fotos de perfil en líneas WhatsApp-Rust

**Carril:** ligero; reutiliza `contact.profilePhotoAssetId`, `media_asset` y el almacenamiento privado existente. Sin migración.

## Problema

La consulta y caché de fotos de perfil solo corría en el cliente WhatsApp Web de Chromium. Después de migrar una línea a WhatsApp-Rust, el CRM conserva las iniciales si no tiene una foto previa o si el archivo cacheado ya no existe.

## Comportamiento

- Cuando la Bandeja, Contactos o Pipeline muestra un contacto de WhatsApp sin foto, el CRM consulta la línea Rust más reciente asociada a esa conversación.
- Si una foto previamente guardada falla al cargarse, el CRM intenta recuperarla de nuevo aunque WhatsApp mantenga la misma URL.
- El servicio Rust consulta el perfil por JID individual y devuelve la URL solo al CRM mediante su endpoint autenticado.
- El CRM valida el origen y formato, guarda la imagen en su almacenamiento privado y sirve el resultado mediante `/api/media/{assetId}` con sesión y aislamiento de organización.
- Si el contacto no tiene foto, la oculta por privacidad, la línea no está disponible o la descarga falla, se conservan las iniciales y el chat sigue funcionando.
- No se consultan grupos, contactos de otros canales ni todos los chats al conectar. Las solicitudes simultáneas del mismo contacto se comparten.

## Verificación manual

1. En una conversación servida por WhatsApp-Rust, abrir un contacto que tenga foto visible en WhatsApp. La foto debe reemplazar las iniciales en la Bandeja y el perfil; navegar a Contactos y Pipeline debe reutilizar el mismo asset local.
2. Abrir un contacto sin foto pública. Deben permanecer las iniciales y la conversación debe seguir operativa.
3. Provocar una respuesta de archivo faltante en un asset de perfil ya asignado. Al volver a mostrar el avatar, debe recuperarse una copia y cargarse desde `/api/media`, sin exponer la URL de WhatsApp al navegador.
4. Confirmar que un contacto de grupo o de un canal distinto no dispara la consulta Rust.
5. Recrear los conectores Rust y comprobar que conservan su sesión persistente; no se borra ni se reemplaza `/datos`.

## Seguridad y límites

- El CRM exige sesión y limita todas las lecturas a la organización autenticada.
- El servicio Rust exige su bearer interno, acepta solo JID de usuario telefónico o LID y nunca recibe grupos.
- Las URLs externas se validan con la misma allowlist, MIME, límite de 1 MiB y control de redirecciones del caché existente.
- La foto solo se persiste en el almacenamiento privado del CRM. El cliente recibe una ruta local autenticada.
- No se agregan dependencias ni se consulta el proveedor desde el navegador.
