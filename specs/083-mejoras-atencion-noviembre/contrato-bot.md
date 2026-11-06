# POST /api/bot/messages — cancelación de una pregunta inicial obsoleta

Se conservan el cuerpo y las respuestas existentes. Se añade HTTP 409 con
`error.code = "reply_superseded"` si el texto saliente pregunta qué plataforma
interesa, no hay salientes anteriores y los entrantes nuevos ya nombran una
plataforma. El cuerpo conserva la forma común `{error:{code,message}}`.

No se envía ni persiste el mensaje, no se devuelve messageId, no se pausa el
chat y no se reintenta esa pregunta. Se deja el entrante nuevo al despacho
correspondiente. No se utiliza este error para rechazar una oferta, pago o
respuesta manual; las guardas de soporte y pausa conservan prioridad.

El adaptador Nea 2.0.2 ya interpreta todos los 409 como CrmConflict: silencio,
sin pending_send ni reintento. Otros clientes deben omitir esa pregunta y
esperar el siguiente despacho; no tratar el error como una entrega confirmada.
