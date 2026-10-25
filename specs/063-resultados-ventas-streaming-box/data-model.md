# Modelo de datos — 063

## `streaming_box_sale`

Guarda un resumen financiero del pedido que Streaming Box confirmó. No es una
réplica del pedido ni contiene campos de acceso del cliente.

| Campo | Tipo | Regla |
|---|---|---|
| `id` | `varchar(191)` | ID interno del CRM |
| `organization_id` | `varchar(191)` | Organización propietaria; FK con borrado en cascada |
| `conversation_id` | `varchar(191)`, nullable | Chat de WhatsApp opcional; FK con `SET NULL` |
| `order_id` | `int` | ID confirmado por Streaming Box |
| `order_code` | `varchar(191)` | Código de pedido confirmado |
| `total_cents` | `int` | Total API multiplicado por 100 y redondeado a entero |
| `currency` | `varchar(191)` | Código ISO de 3 letras |
| `sold_at` | `datetime` | Momento de confirmación observado por el CRM |
| `created_at`, `updated_at` | `datetime` | Auditoría local |

Índices: único `(organization_id, order_id)` para idempotencia y
`(organization_id, sold_at)` para las consultas del periodo. La suma solo
incluye la moneda escogida para el tablero; los pedidos en otras monedas se
cuentan aparte.
