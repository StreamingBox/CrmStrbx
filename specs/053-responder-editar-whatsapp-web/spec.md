# 053 — Citar y editar mensajes de WhatsApp Web

**Carril:** ciclo completo — se amplía el modelo persistido de mensajes y el
contrato SSE que actualiza la bandeja.

## Problema

En la bandeja no se puede contestar un mensaje específico con una cita ni
corregir un texto ya enviado. El operador debe poder hacerlo como en WhatsApp
Web y ver el mismo resultado en ambos lados.

## Comportamiento observable

- Al seleccionar un mensaje, la bandeja ofrece **Responder**. El compositor
  muestra a quién y qué se cita, permite cancelar esa acción y envía una
  respuesta real vinculada al mensaje original en WhatsApp Web.
- La cita se ve en el mensaje enviado y en el CRM, incluso si el original no
  está cargado en el hilo. Cuando el original sí está en el hilo, tocar la cita
  lleva a ese mensaje.
- En los mensajes de texto salientes de WhatsApp Web aparece **Editar** cuando
  WhatsApp todavía permite modificarlo. El compositor carga el texto actual;
  guardar cambia el mensaje existente, no crea uno nuevo. El CRM indica que fue
  editado y conserva el texto actualizado.
- Las ediciones hechas desde WhatsApp Web también actualizan el CRM en tiempo
  real.
- Las acciones solo aparecen para conversaciones respaldadas por una sesión
  QR activa. Editar solo se permite en mensajes salientes de texto del propio
  negocio; citar permite mensajes entrantes o salientes, incluidos mensajes con
  adjuntos.
- Si la sesión, el mensaje o la ventana de edición ya no están disponibles, el
  CRM explica el fallo y conserva el borrador. Una cita nunca se degrada en
  silencio a un mensaje sin referencia.

## Criterios de aceptación

1. Una respuesta seleccionada desde la bandeja llega a WhatsApp con el mensaje
   original citado y muestra una vista previa en el CRM.
2. Se puede citar un mensaje de texto o multimedia; una cita a un mensaje no
   local conserva remitente y resumen del contenido.
3. Un operador puede editar un mensaje propio de texto mientras WhatsApp lo
   permita. El mensaje se modifica en WhatsApp y la misma burbuja queda
   actualizada en el CRM con marca de edición.
4. Una edición hecha desde el teléfono enlazado se refleja en el CRM sin
   duplicar el mensaje.
5. Entrantes, multimedia saliente, otro tenant, otra conversación, otra sesión
   QR o un mensaje de otro canal nunca se pueden editar ni citar enviando a un
   destino distinto.
6. Si WhatsApp rechaza una edición o respuesta citada, no se guarda un estado
   falso ni se manda un mensaje plano como sustituto; el borrador permanece
   disponible.
7. El esquema y el DTO son compatibles con mensajes antiguos: referencias,
   resumen de cita y fecha de edición pueden ser nulos.

## Fuera de alcance

- Editar mensajes entrantes, mensajes multimedia salientes o mensajes de Meta
  Cloud API y canales sociales.
- Reescribir el historial de revisiones: el CRM almacena y muestra el texto
  vigente y la marca de edición.
- Citas de mensajes que no pertenezcan al mismo chat/sesión, o envío de una
  respuesta citada a través de un transporte distinto.

## Constitution check

- **I y III:** toda lectura/escritura se limita a la organización autenticada,
  conversación y sesión QR propietaria; no se expone el identificador de
  remitentes de WhatsApp ni secretos.
- **II:** se usa el adaptador QR existente, sin nueva dependencia ni cambio de
  transporte.
- **IV:** eventos `message_edit` actualizan por el ID de WhatsApp ya único; los
  duplicados se vuelven operaciones idempotentes.
- **V y IX:** migración, contrato SSE, pruebas infelices y self-test visible en
  UI son puertas de completitud. El envío real solo se prueba con destinatarios
  allowlist y volumen mínimo; si no hay una línea de prueba disponible, queda
  marcado para verificación humana.
- **VI:** ciclo completo por modificación del modelo de datos y del SSE.
- **VII:** el límite efectivo de edición lo decide WhatsApp Web, no un temporizador
  del cliente. La UI oculta la acción al pasar 15 minutos, pero el servidor
  maneja el rechazo de WhatsApp como autoridad final.
