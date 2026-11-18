# Modelo de datos — código Netflix una vez por pedido

## `streaming_box_code_order_cooldown`

Una fila conserva el último intento automático de código temporal por pedido de
una organización.

| Campo | Tipo | Regla |
|---|---|---|
| `id` | texto | Clave primaria generada por el CRM; para el backfill se usa UUID de MariaDB. |
| `organization_id` | texto | Obligatorio; clave única compuesta con el pedido y FK a `organization`. |
| `order_id` | entero | ID de pedido de Streaming Box; clave única compuesta con la organización. |
| `request_id` | texto | Identifica el intento que posee el bloqueo; no contiene el OTP. |
| `requested_at` | timestamp | Inicio de la ventana de 30 días. |
| `created_at`, `updated_at` | timestamp | Auditoría técnica de creación y actualización. |

No se guarda `conversation_id`: el bloqueo pertenece al pedido y debe sobrevivir
a la eliminación de un chat. Tampoco se guarda el código temporal.

## Migración

La migración `0025_codigo_netflix_una_vez_por_pedido` crea la tabla y copia la
fecha más reciente de los bloqueos por suscripción existentes, agrupados por
organización y pedido. La tabla histórica de solicitudes y la tabla anterior de
bloqueos no se modifican.
