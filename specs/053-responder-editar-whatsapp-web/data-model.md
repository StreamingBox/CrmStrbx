# Modelo de datos — 053

La tabla existente `message` recibe columnas aditivas:

| Columna | Tipo | Uso |
|---|---|---|
| `reply_to_message_id` | `text`, nullable, FK `message.id`, `ON DELETE SET NULL` | Mensaje citado local, si está disponible en el mismo hilo. |
| `reply_to_wa_message_id` | `text`, nullable | ID serializado del mensaje citado en WhatsApp Web. |
| `reply_to_text` | `text`, nullable | Texto/caption de cita para render persistente. |
| `reply_to_sender_name` | `text`, nullable | Nombre del participante citado. |
| `reply_to_type` | `text`, nullable | Tipo del original (`text`, `image`, `document`, etc.) para resumen de adjuntos. |
| `edited_at` | `timestamp`, nullable | Última edición confirmada por WhatsApp. |

El snapshot no contiene bytes de adjuntos ni datos de contacto ajenos. La FK
local es solo una ayuda de navegación; el snapshot permite mostrar una cita
después de borrar el mensaje padre. Todos los mensajes históricos quedan con
estas columnas en `NULL`.
