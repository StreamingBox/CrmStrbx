# Plan — 043 Grupos en WhatsApp Web

**Carril:** ciclo completo.

## Revisión constitucional

- I/III: grupos, contactos y mensajes conservan `organization_id`; toda lectura
  queda limitada a la organización y a la conversación autorizada.
- II/VIII: se reutiliza el transporte QR ya configurado; no se añade un servicio
  externo y se mejora la atención manual de conversaciones reales.
- IV: cada evento mantiene `wa_message_id` único; la identidad estable del grupo
  evita conversaciones duplicadas.
- V/IX: gates automatizados y prueba de la UI/mensajería; si no hay sesión y BD
  local disponibles, dejar explícita la verificación en vivo pendiente.
- VI: spec, plan, modelo, contrato y tareas se escriben antes de implementar.
- VII: WhatsApp Web no garantiza que el nombre del participante esté siempre
  disponible; se guarda null y la interfaz lo omite en ese caso.

## Diseño

1. Marcar `contact.is_group` y guardar opcionalmente `message.sender_name`; ambos
   cambios son aditivos con valores existentes preservados.
2. Resolver la identidad del grupo por JID, tomar el nombre desde el chat y el
   remitente desde `Message.author`; crear contactos de grupo sin teléfono,
   consecutivo ni lead.
3. Recibir tanto mensajes entrantes como ecos manuales de grupo en el mismo
   proceso idempotente. Omitir despacho IA y actividad de leads para grupos.
4. Extender el DTO interno de Inbox y el DTO de mensajes, y añadir filtros de
   Chats/Grupos con distintivo de grupo y nombre de remitente.
5. En `prepareSend`, usar el JID como destino solo para los grupos de WhatsApp
   Web y preservar la sesión asignada. El resolvedor valida/pasa el JID sin
   convertirlo a teléfono. Mantener el envío Cloud API actual sin cambios.
6. Ocultar contactos-grupo del directorio de prospectos, manteniéndolos
   disponibles en la bandeja.

## Fases

1. **Contrato/modelo:** actualizar Drizzle, DTOs y generar/revisar la migración
   MySQL aditiva siguiente a `0002_conversation_tags`.
2. **Ingesta/ruteo:** soportar JID de grupo, nombre, autor, mensajes manuales,
   adjuntos y salida por la misma cuenta QR; no asignar consecutivo/lead ni IA.
3. **Bandeja:** añadir filtros Chats/Grupos, distintivos y nombre del remitente.
4. **Verificación:** pruebas de identidad, conteo, idempotencia, envío seguro,
   sincronización manual y regresión individual; ejecutar typecheck, lint, tests
   y build. Con entorno vivo, ejercer recibir/responder texto y multimedia.

## Complejidad justificada

- Dos columnas aditivas son necesarias: la identidad de grupo no es un teléfono,
  y el autor no debe mezclarse dentro del cuerpo del mensaje.
- Los grupos reutilizan `contact.wa_identity` para el JID estable y la clave
  generada de conversación ya separa cada sesión QR; no se agrega una tabla de
  chats ni una segunda columna redundante de destino.
