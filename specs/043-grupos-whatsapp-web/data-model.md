# Modelo de datos — 043 Grupos en WhatsApp Web

## `contact.is_group`

| Columna | Tipo | Regla |
|---|---|---|
| `is_group` | boolean NOT NULL | Default `false`; aditivo para contactos actuales |

Para grupos: `channel = whatsapp`, `wa_identity = <JID @g.us>`, `phone = NULL`,
`client_number = NULL`, `is_group = true`. El JID ya es único dentro de la
organización por `contact_org_channel_identity_uq`. Cada sesión conserva una
conversación propia por la clave actual de conversación, que incluye
`whatsapp_web_account_id`.

## `message.sender_name`

| Columna | Tipo | Regla |
|---|---|---|
| `sender_name` | text nullable | Nombre de perfil del participante cuando el mensaje entró desde un grupo |

No altera `message.text`; por lo tanto no cambia transcripciones, búsqueda,
idempotencia ni el contenido entregado a sistemas existentes. Mensajes directos,
mensajes salientes y filas previas conservan `NULL`.

## Índices, aislamiento y migración

No se agregan índices: las consultas de bandeja ya seleccionan por
`conversation.organization_id`, y la identidad usa el índice único actual de
contacto. La migración es aditiva, con default preservador para
`contact.is_group`; `message.sender_name` admite null. Todas las lecturas y
escrituras siguen acotadas por organización y por ID de conversación.
