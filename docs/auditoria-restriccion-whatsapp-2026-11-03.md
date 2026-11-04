# Restricción de WhatsApp 4 del 3 de noviembre de 2026

## Evidencia

- Línea: WhatsApp 4, `+573247708187`, cuenta `waweb_o65tfyde442l18exdup7`.
- WhatsApp emitió `LOGOUT` a las 14:48:50 de Colombia. Ese evento confirma el
  cierre de sesión, pero no explica el motivo de la sanción reportada por el dueño.
- Desde las 00:00 de Colombia hasta la consulta (aproximadamente 15:23):
  46 entrantes individuales en 18 chats; 43 salientes del operador del CRM,
  dos ecos del teléfono y un saliente automático de origen `template`.
- Ningún saliente registrado de esa línea a grupos. Máximo de cinco salientes
  del operador en un minuto. No se hallaron respuestas automáticas idénticas
  en el mismo chat en cinco minutos, ni salientes automáticos sin entrante en 24 h.
- Servidor sin reinicio en ese momento, unos 3,2 GiB disponibles al comenzar
  la revisión. No hay evidencia de que el fallo sea consecuencia de falta de RAM.
- Tras el cierre se volvieron a emitir códigos QR entre las 15:17 y 15:22.
  El conector automático tenía `qrMaxRetries: 0`, es decir, renovación ilimitada.
- Después de `LOGOUT` aparece un rechazo de promesa `detached Frame`: coincide
  con la destrucción del navegador y la reinyección interna del conector. Es
  posterior al cierre; no demuestra el origen de la restricción.

## Corrección publicada

- Pausa de la línea por ID y teléfono, sin fecha de vencimiento. Impide vincular,
  enviar y ejecutar bot/saludos/recordatorios. Se desactiva `auto_connect`.
- Tres reintentos máximos de QR y parada al agotarlos, también en modo automático.
- Tres reconexiones consecutivas fallidas como máximo; la parada se conserva
  en la preferencia de conexión de la base de datos.
- Los estados de rechazo se atienden en `change_state`, sin esperar al sondeo.
  `UNPAIRED` durante el emparejamiento inicial se admite como parte normal del QR;
  perder el vínculo después de estar conectado sí exige revisión.
- Se vuelve a comprobar la sesión después de preparar el mensaje, antes del
  envío real; una sesión detenida durante esa preparación no sigue enviando.

## Alcance y límites

Las consultas agregan metadatos y no necesitan copiar textos ni credenciales
de clientes. No se enviaron mensajes de prueba a clientes ni llamadas al modelo.
Los recuentos pertenecen a lo registrado por el CRM; no demuestran que la cuenta
carezca de otras señales, reportes o actividad que WhatsApp tenga en cuenta.

WhatsApp indica que las restricciones pueden estar relacionadas con spam,
mensajería automática o masiva. El transporte QR no es la Cloud API oficial;
limitar su recuperación no convierte ese conector en un transporte autorizado
ni garantiza que se levante o no se repita una restricción. No se cambia de
identidad, navegador o cuenta para eludirla.

Fuentes oficiales consultadas el 2026-11-03:

- [Información acerca de las cuentas restringidas](https://faq.whatsapp.com/717472490411581?lang=es).
- [Uso responsable de WhatsApp](https://faq.whatsapp.com/361005896189245/?eea=0&locale=en_US).

La siguiente revisión requiere comprobar en el teléfono el estado de la línea
antes de retirar la pausa; no se reactiva por el simple paso de seis horas.

## Revisión posterior del mismo día

El propietario confirmó que el contador terminó y que la línea vuelve a
funcionar en WhatsApp Business del teléfono. Se retiró la suspensión total por
ID y teléfono para permitir una conexión manual. Permanecen el modo de atención
manual y `auto_connect=false`: agente, saludos y recordatorios no se reactivan.
No se reproducen respuestas ni recordatorios pendientes. La habilitación de la
conexión no confirma por sí sola el escaneo del QR ni la recepción de mensajes.
