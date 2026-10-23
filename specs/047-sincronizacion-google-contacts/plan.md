# Plan de implementación: Sincronización con Google Contacts

**Rama:** `codex/hostinger-mariadb` · **Fecha:** 2026-10-22 · **Spec:** [spec.md](spec.md)

## Resumen

Añadir un conector People API opt-in para que los cambios de contactos del CRM lleguen a Google de forma idempotente. OAuth de servidor, un outbox/estado por contacto en MariaDB, reconciliación periódica en el worker Node existente y botón de backfill/estado en Contactos. La exportación CSV permanece.

## Contexto técnico

- **Lenguaje:** TypeScript estricto, Node.js 20, Next.js App Router.
- **Dependencias:** REST con `fetch`, sin SDK adicional.
- **Almacenamiento:** MariaDB/MySQL vía Drizzle; secretos AES-256-GCM existente.
- **Pruebas:** Vitest unitarias, typecheck/lint/build; OAuth real pendiente de las credenciales Google del dueño.
- **Entorno:** Ubuntu/Docker self-hosted; `APP_BASE_URL` es el origen OAuth.
- **Restricciones:** no bloquear alta/actualización local ante fallos de Google; solo contactos persona con teléfono internacional; writes Google secuenciales por cuenta.

## Revisión constitucional

- Cumple I/III/IV: secretos cifrados, `scoped()` por organización, estado/outbox persistente e idempotencia.
- Cumple II: `GOOGLE_CONTACTS_SYNC` apagado por defecto, adaptador dedicado, cuenta propia, CRM degradado sin Google y mock para pruebas.
- Cumple V/IX: pruebas unitarias de bandera/API People, typecheck, lint y build; prueba real OAuth pendiente de las credenciales del dueño.
- Cumple VI: ciclo completo documentado antes del código por migración y nuevos contratos internos.
- No se modifica `/api/bot/*`, webhook ni contratos SSE.

## Diseño

1. Tabla de conexión OAuth por organización; tabla de autorización de un solo uso con estado aleatorio hasheado y client secret cifrado; tabla por contacto con recurso/etag/hash/estado/reintento.
2. OAuth code flow server-side, `state` de un solo uso, `access_type=offline`, `prompt=consent`; callback exacto `${APP_BASE_URL}/api/google-contacts/callback`.
3. Adaptador People API: enumera contactos para el backfill y busca coincidencias exactas por teléfono normalizado. Actualiza solo nombres/teléfonos/notas/campos CRM; respeta `etag`; mutations seriales.
4. Worker Node singleton cada 15 s: detecta hashes nuevos y procesa hasta 25 filas pendientes por organización por tanda; errores y reintentos quedan persistidos. Sync manual encola todo y lanza una tanda.
5. UI owner/admin en Contactos: estado, conectar, URI callback copiable, sincronizar, métricas y desconectar.

## Riesgos y mitigaciones

- **Colisión por teléfono repetido:** no fusionar ni crear; marcar ambiguo.
- **Cambios externos/etag obsoleto:** re-leer una vez y reintentar actualización; preservar otros campos.
- **Cuotas o Google no disponible:** lotes limitados, errores persistentes y backoff; no afecta CRM.
- **Un solo proceso de aplicación:** worker singleton con guardia local; despliegue objetivo es una instancia. El botón manual comparte el mismo candado.
- **Publicación/consentimiento Google:** no automatizar acciones en Cloud Console; guía al dueño en quickstart.

## Estructura

```text
src/app/(app)/contacts/page.tsx
src/components/contacts/google-contacts-sync.tsx
src/app/api/google-contacts/{route,connect/route,callback/route,sync/route,disconnect/route}.ts
src/server/google-contacts/{flag,credentials,oauth,people,sync,worker}.ts
src/lib/db/schema.ts
drizzle/mysql/0004_*.sql
tests/unit/google-contacts-*.test.ts
scripts/e2e-google-contacts.mjs
specs/047-sincronizacion-google-contacts/
```
