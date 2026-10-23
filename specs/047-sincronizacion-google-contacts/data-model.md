# Modelo de datos — sincronización Google Contacts

Todas las tablas son de dominio, llevan `organization_id` no nulo con FK/cascade e índices por organización.

## `google_contacts_credentials`

- Una fila por organización (unique org).
- `client_id` público del OAuth client; client secret cifrado (`cipher/iv/tag`); refresh token cifrado (`cipher/iv/tag`).
- `account_email`, `status` (`connected`/`error`), `last_sync_at`, timestamps.
- Al desconectar se elimina la fila y el estado asociado; no se llama a borrar contactos Google.

## `google_contacts_oauth_attempt`

- Estado OAuth de un solo uso: hash SHA-256 de nonce, organization, user, client id y client secret cifrado, `expires_at`, timestamp.
- Unique hash; callback elimina/consume el intento solo si coincide sesión, org y vigencia. Filas vencidas se limpian al iniciar otro flujo.

## `google_contacts_sync`

- Una fila por contacto CRM (`organization_id`, `contact_id` unique, ambas FK/cascade).
- `google_resource_name` y `google_etag` para actualizar sin recrear; `content_hash` del payload del CRM.
- `status` (`pending`, `synced`, `skipped`, `error`), `last_error`, `attempts`, `retry_at`, timestamps.
- Índice org/status/retry para que el worker tome pendientes; resourceName único por organización cuando no es null.

## Datos administrados en Google

- Nombre visible: etiqueta CRM (bandera + `Cliente #000001`); el nombre original va en campo definido por el usuario.
- Teléfono E.164; nota, consecutivo y canal como campos CRM.
- Al actualizar, no se reemplazan correo, foto, dirección ni otros campos no administrados por el CRM.
