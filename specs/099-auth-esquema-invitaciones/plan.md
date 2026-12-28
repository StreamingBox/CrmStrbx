# Plan: compatibilidad del esquema de invitaciones

1. Declarar `createdAt` en el esquema Drizzle de `invitation`, con el mismo
   nombre y valor predeterminado usado por las otras tablas de Better Auth.
2. Generar y revisar una migración MySQL aditiva para `created_at`.
3. Verificar tipos, lint, pruebas y build; comprobar que el migrador incluye el
   nuevo SQL y que la versión de Better Auth deja de rechazar el esquema.
4. Publicar una versión patch y confirmar en producción que la app está sana y
   que el endpoint de autenticación ya no registra `SCHEMA_MISMATCH`.

No se deshabilita la validación de Better Auth ni se modifica el esquema en
producción manualmente: el migrador versionado aplica el cambio al arrancar.
