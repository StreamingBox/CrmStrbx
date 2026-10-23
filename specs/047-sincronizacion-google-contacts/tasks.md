# Tareas — Sincronización Google Contacts

## Fase 1: Persistencia y bandera

- [x] T001 Añadir `GOOGLE_CONTACTS_SYNC` apagada por defecto a `src/lib/env.ts`, `.env.example`, Compose, CI y documentación.
- [x] T002 Añadir las tablas de credenciales, intentos OAuth y estado por contacto a `src/lib/db/schema.ts`; generar y revisar migración MySQL aditiva.
- [x] T003 Añadir tests de flag off/on y contrato del adaptador People API; faltan pruebas aisladas de persistencia/cifrado multi-tenant.

## Fase 2: OAuth

- [x] T004 Implementar almacenamiento cifrado y estado OAuth hasheado, corto y de un uso.
- [x] T005 Implementar connect y callback, exigir owner/admin y validar el mismo usuario/organización.
- [ ] T006 Tests de CSRF, sesión incorrecta, token-denied, expiración y secreto nunca devuelto.

## Fase 3: Sync People API

- [x] T007 Implementar adaptador Google: refresh token, listar contactos con paginación, create/update secuenciales y etag.
- [x] T008 Proyección CRM, hash estable, match E.164, colisiones CRM/Google y omisión sin teléfono/grupos.
- [x] T009 Implementar reconciliación persistente y backoff; la prueba unitaria directa del worker queda pendiente.
- [x] T010 Conectar worker al arranque Node con bandera y guardia singleton.
- [x] T011 Implementar GET status, POST sync y DELETE disconnect; pruebas de autorización/rutas pendientes.

## Fase 4: UI y verificación

- [x] T012 Agregar tarjeta Google Contacts a Contactos para owner/admin: credenciales OAuth, URI, estado, sincronizar y desconectar.
- [ ] T013 Añadir E2E mock para OAuth/sync feliz e infeliz y confirmar ausencia de llamadas cuando flag off.
- [x] T014 Ejecutar typecheck, lint, suite completa (1.200 pruebas) y build de producción.
- [ ] T015 Verificar flujo local en navegador y mock People API; OAuth real queda pendiente hasta credenciales/dominio del usuario.
- [x] T016 Actualizar guía paso a paso de VPS/Google Cloud.
