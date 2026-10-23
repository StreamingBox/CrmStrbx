# Modelo de datos — 042 Etiquetas de conversaciones

## `conversation_tag`

| Columna | Tipo | Regla |
|---|---|---|
| `id` | text PK | Prefijo `tag_` |
| `organization_id` | text FK | Obligatorio; cascada al borrar organización |
| `name` | varchar | 1–32 caracteres; único por organización |
| `name_key` | varchar | Nombre con espacios normalizados y minúsculas; clave única |
| `color` | text enum | Una de seis opciones fijas de la UI |
| `created_at` | datetime | Default de base de datos |

Índice único `(organization_id, name_key)` para que diferencias de mayúsculas
o espacios no creen duplicados.

## `conversation_tag_assignment`

| Columna | Tipo | Regla |
|---|---|---|
| `id` | text PK | Prefijo `tga_` |
| `organization_id` | text FK | Obligatorio; cascada al borrar organización |
| `conversation_id` | text FK | Conversación etiquetada; cascada al borrarla |
| `tag_id` | text FK | Etiqueta asignada; cascada al borrarla |
| `created_at` | datetime | Default de base de datos |

Índice único `(organization_id, conversation_id, tag_id)` e índices org-first
para lectura por conversación y por etiqueta. La API verifica que la
conversación y todas las etiquetas pertenezcan a la organización autenticada.
