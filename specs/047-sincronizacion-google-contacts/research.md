# Investigación — Google Contacts

## Fuentes primarias

- OAuth de servidor, `state`, URI exacta y acceso offline: https://developers.google.com/identity/protocols/oauth2/web-server
- People API `people.connections.list` y paginación: https://developers.google.com/people/api/rest/v1/people/connections/list
- Crear/actualizar contactos, `etag` y escrituras secuenciales: https://developers.google.com/people/v1/contacts
- Scope necesario para escribir contactos: https://developers.google.com/people/api/rest/v1/people/updateContact
- Scope sensible y excepción de uso personal: https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification

## Decisiones derivadas

- Usar OAuth code flow confidencial de servidor, no API key ni service account: los contactos son datos del usuario autenticado.
- Pedir `contacts` porque el CRM debe leer para evitar duplicados y escribir/actualizar; `contacts.readonly` no alcanza.
- Utilizar `state` aleatorio, hasheado en MariaDB, asociado a user/organization y de un solo uso; el callback exige la misma sesión.
- Obtener una lista paginada de contactos Google con campos mínimos y construir índice por dígitos E.164 para el backfill. Las siguientes ejecuciones usan correspondencia persistida; solo vuelven a enumerar si hay nuevos contactos sin mapear.
- Actualizar por `resourceName` con `etag` y una máscara limitada a campos administrados por CRM.
- Google documenta que las escrituras del mismo usuario deben ser secuenciales; no ejecutar `Promise.all` para upserts.
- Los scopes sensibles pueden requerir revisión; uso personal limitado puede acogerse a la excepción oficial, pero una app externa publicada sin verificar puede mostrar advertencia y límites.
