# Modelo de datos — 064

## `ai_credentials.provider`

- Se agrega el valor de aplicación `meta_muse_spark` a la unión enum de Drizzle.
- La columna física existente en MariaDB es `varchar(191)`, por lo que acepta este ID sin alterar la tabla.
- No se cambia el cifrado, la cardinalidad por organización, índices ni claves.
- No se requiere migración. La clave de Meta se guarda en las columnas cifradas existentes.
