# Modelo de datos — Ventas y notificaciones Android

## `sale_reminder`

- Una fila por suscripción que el CRM vendió desde una conversación, con el ID
  de la línea de WhatsApp que recibió el chat al confirmar la venta.
- Clave de idempotencia: `(organization_id, subscription_id)`.
- FK a conversación/contacto; al borrar la conversación se elimina también la
  programación asociada, para no enviar mensajes a un chat que el operador borró.
- Guarda `order_id`, código de pedido, `account_id`, plataforma, `expires_on`,
  `remind_on`, estado, `attempted_at`, `sent_at` y un error breve saneado.
- Si la línea original se desconecta, cambia o no se pudo identificar, el worker
  no envía por otra línea y deja el recordatorio en `needs_review`.
- No guarda correo, contraseña, PIN, token de credencial ni contenido del chat.
- Fechas como `DATE` interpretadas en `America/Bogota`; tres días antes para
  planes mayores a tres días, día del vencimiento para planes cortos.
- Estados: `pending`, `sending`, `sent`, `needs_review`, `skipped`.
- Índices por organización/estado/fecha y por conversación/fecha.

## `push_device`

- Token FCM identificado por `token_hash = SHA-256(token)` y cifrado como
  `token_cipher`, `token_iv`, `token_tag` con la llave existente del CRM.
- FK a organización y usuario; un token queda asociado a una sola sesión de
  usuario/organización y puede reubicarse al registrarse de nuevo.
- `enabled`, `last_seen_at`, fechas de creación/actualización. La tabla es solo
  para la aplicación Android.
- Índice único global por hash (un teléfono pertenece a una sola organización)
  y otro por organización/usuario/estado.
- La API de registro no devuelve el token almacenado.

## Migración

- Es aditiva: crea las tablas e índices nuevos y columnas para guardar la línea
  original de los recordatorios. No modifica filas de contactos, mensajes,
  conversaciones, ventas externas ni suscripciones.
- No se crean filas para ventas previas al despliegue: no existe una relación
  fiable histórica entre esas suscripciones y chats.
