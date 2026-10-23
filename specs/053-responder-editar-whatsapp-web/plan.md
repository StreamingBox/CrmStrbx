# Plan — 053 Citar y editar mensajes de WhatsApp Web

## Revisión constitucional

### Antes del diseño

- El modelo actual no guarda contexto citado ni la fecha de edición, por lo que
  mostrar la operación correctamente tras una recarga requiere migración.
- `message.updated` es una nueva notificación SSE; debe publicarse después de
  guardar en MariaDB y limitarse a la organización dueña.
- No se agrega dependencia de runtime. Las capacidades se implementan con
  `whatsapp-web.js` ya instalado y sus adaptadores actuales.
- Se prohíbe fallback silencioso: un fallo de cita debe evitar el envío sin
  contexto, y un fallo de edición no puede mutar el registro local.

### Tras el diseño

- Los snapshots de cita se guardan dentro de `message` y el ID local original
  es nullable; así se conserva la cita aunque no exista el mensaje original en
  el CRM o se elimine la conversación citada.
- Cada servicio comprueba organización, conversación, prefijo de sesión QR y
  tipo/dirección permitidos antes de llamar a WhatsApp. Se mantiene un único
  evento idempotente por `wa_message_id`.
- No hay historial sensible de revisiones, colas ni dependencias nuevas.
- **Resultado:** cumple Principios I–IX; sin complejidad excepcional pendiente.

## Arquitectura

1. Ampliar la tabla `message` con `reply_to_message_id` nullable, `reply_to_wa_message_id`,
   `reply_to_text`, `reply_to_sender_name`, `reply_to_type` y `edited_at`.
   `reply_to_message_id` referencia el mensaje local con `ON DELETE SET NULL`;
   los demás campos forman el snapshot legible si ese mensaje desaparece.
2. Extender `MessageDto` y `serializeMessage` con esa información. La ingesta de
   WhatsApp Web extrae la cita del mensaje cuando existe y resuelve el padre
   local por `wa_message_id`; el texto citado nunca incluye datos de otros
   tenants.
3. Extender `sendText` para aceptar un ID de cita opcional. Tras el pre-vuelo
   normal, el servicio valida que el mensaje citado pertenezca a la misma
   organización, conversación y cuenta QR y envía mediante `Message.reply()`.
   Persistir el padre y el snapshot solo tras confirmación de WhatsApp.
4. Añadir operación autenticada para editar por ID local. Validar mensaje
   saliente de tipo texto, propietario de la misma sesión y conversación;
   ejecutar `Message.edit()`, después persistir nuevo texto/`edited_at` y
   publicar `message.updated`. WhatsApp es la autoridad final sobre el plazo.
5. Escuchar `message_edit` del cliente QR y actualizar idempotentemente la fila
   por `wa_message_id`, publicando el mismo evento SSE.
6. En la bandeja, ofrecer responder sobre un mensaje seleccionado y editar
   únicamente en salientes de texto elegibles de WhatsApp Web. Mostrar panel de
   acción en el compositor, cancelación, estado editado y salto a la cita
   original cuando esté cargada.
7. Actualizar el contrato SSE y sumar cobertura de validación, rechazo, evento
   entrante de edición, persistencia y UI.

## Migración y compatibilidad

- Migración aditiva. Los mensajes existentes conservan los nuevos campos como
  `NULL` y el formato JSON previo de envío continúa siendo válido.
- Las rutas Meta y sociales siguen enviando texto común; rechazan `replyToMessageId`
  en vez de ignorarlo.
- La cita se ejecuta solamente por la sesión QR que recibió el mensaje.
- No se revela un estado optimista de edición. Una respuesta citada aparece al
  confirmarse la operación; un fallo deja intacto el borrador.

## Verificación

- Unit/integration: resolver citas bajo alcance de organización y conversación;
  rechazar entrante, multimedia saliente, mensaje de otra sesión/canal;
  deduplicar `message_edit`; confirmar que una falla no actualiza BD.
- E2E local con mocks del transporte: seleccionar Responder, confirmar el
  snapshot, enviar con cita, seleccionar Editar, guardar y comprobar que se
  actualiza la misma burbuja; probar rechazo y cancelación.
- Correr `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, migración y
  self-test de UI.
- Antes de publicar, confirmar CI y preflight de producción; no ejecutar mensajes
  a clientes para validar.
