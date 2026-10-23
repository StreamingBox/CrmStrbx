# Modelo de datos — 041 Respuestas rápidas

## `quick_reply`

| Columna | Tipo | Regla |
|---|---|---|
| `id` | text PK | ID con prefijo `qr_` |
| `organization_id` | text FK | obligatorio; cascade al borrar la organización |
| `shortcut` | text | atajo sin `/`, normalizado a minúsculas |
| `body` | text | mensaje que se inserta en el compositor |
| `created_at` | datetime | default de base de datos |
| `updated_at` | datetime | default de base de datos; cambia al editar |

Restricción única `(organization_id, shortcut)`. Todas las consultas llevan el
alcance de organización autenticada.
