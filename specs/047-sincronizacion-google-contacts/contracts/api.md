# Contrato interno — API Google Contacts

Todas las rutas requieren sesión y rol owner/admin, salvo callback OAuth, que requiere la sesión del mismo owner que inició el flujo. Con `GOOGLE_CONTACTS_SYNC` apagado responden 404.

## `GET /api/google-contacts`

`200 { enabled, connection: null | { status, accountEmail, lastSyncAt }, counts: { pending, synced, skipped, error, total, latestError } }`. No devuelve secretos ni tokens.

## `POST /api/google-contacts/connect`

Entrada `{ clientId, clientSecret }`; valida URL/origen de la app, guarda intento temporal cifrado y devuelve `{ authorizationUrl, redirectUri }`. No refleja `clientSecret`.

## `GET /api/google-contacts/callback`

Callback de Google `code/state` o `error/state`; consume el `state` una sola vez y exige sesión owner del mismo usuario/organización. Éxito redirige a `/contacts?googleContacts=connected`; fallos redirigen a `/contacts?googleContacts=error` sin incluir código OAuth/secretos.

## `POST /api/google-contacts/sync`

Encola el backfill/reconciliación y devuelve `202 { queued, counts }`; el worker procesa tandas en segundo plano y la UI consulta estado.

## `DELETE /api/google-contacts/disconnect`

Elimina credenciales y estados locales y detiene nuevas sincronizaciones. No borra el contenido Google. Devuelve `{ ok: true }`.

## Errores

- `401 unauthorized`, `403 forbidden`, `404 feature_disabled` según middleware/flag.
- `409 google_not_connected` sin autorización válida.
- `422 invalid_body` para datos mal formados.
- Errores parciales de People API se registran por contacto y no convierten el CRM en 500; el response de sync incluye conteos.
