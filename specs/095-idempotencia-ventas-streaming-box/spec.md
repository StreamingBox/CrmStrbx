# 095 — Ventas y renovaciones idempotentes desde el CRM

**Carril:** ciclo completo — agrega persistencia de operaciones y cambia la
integración administrativa de Streaming Box.

**Estado:** esta especificación documenta el comportamiento implementado para
revisión; se escribió después de iniciar el cambio, no como aprobación previa
del diseño.

## Problema

Las ventas y renovaciones iniciadas desde el CRM se cobran directamente desde
el navegador. Si la red falla entre el cobro, el envío al cliente y el registro
de seguimiento, queda incierto qué parte terminó y repetir la acción puede
cobrar dos veces o entregar datos repetidos.

## Comportamiento observable

- El CRM envía las operaciones de venta y renovación a su backend. El backend
  usa las credenciales administrativas de Streaming Box ya guardadas y
  cifradas; no copia cookies ni contraseñas al navegador.
- Una venta o renovación desde un chat persiste una intención con clave
  idempotente y huella del contenido antes de llamar a Streaming Box. La API de
  Streaming Box confirma la operación con la misma clave antes de que el CRM
  envíe el texto de entrega.
- Repetir la misma clave y el mismo contenido reanuda o devuelve la misma
  operación. Reutilizar una clave con contenido distinto se rechaza. Ningún
  reintento de entrega vuelve a cobrar.
- Para una venta desde un chat, el CRM envía una sola vez el `deliveryMessage`
  que confirmó Streaming Box y luego registra venta, recordatorios y estado de
  la operación en una transacción local. Para una renovación, conserva la
  suscripción y cuenta que usa ese cliente; no consume inventario nuevo.
- Si el CRM pierde la respuesta del cobro, repite la llamada a Streaming Box
  con la misma clave y obtiene la operación original. La API externa conserva
  la clave y su huella dentro de la misma transacción que debita la billetera.
- Si el envío al chat devuelve una respuesta incierta, el CRM busca el mensaje
  saliente por el identificador de operación. Si lo encuentra, continúa el
  registro. Si no puede demostrar que se envió, detiene el reintento automático
  y marca la operación para revisión; no duplica credenciales.
- Si ya existe el mensaje correlacionado y falló el registro local, repetir la
  operación solo completa el registro de la venta y los recordatorios.
- La entrega queda cifrada en la intención mientras se requiere para terminar
  o revisar el proceso. Se borra al registrar la operación o al cumplir el TTL
  de seguridad. Las respuestas y logs no incluyen credenciales.
- La pantalla Ventas también usa el backend para consultar catálogo, inventario,
  usuarios y ejecutar la venta; conserva la entrega para mostrarla/copiarla,
  sin enviar mensajes desde esa pantalla.

## Criterios de aceptación

1. Dos solicitudes concurrentes con la misma clave generan un solo pedido y un
   solo débito en Streaming Box.
2. La misma clave con un carrito o suscripción diferente devuelve conflicto y
   no cambia billetera ni inventario.
3. Una caída después de confirmar Streaming Box puede reanudarse con la misma
   clave y recupera el mismo pedido y el mismo texto de entrega.
4. Una venta en chat registra el mensaje una sola vez, y venta, recordatorios
   y estado `recorded` quedan juntos en la transacción CRM.
5. Una renovación parte de la suscripción vinculada al chat, no de una cuenta
   nueva del inventario; envía al cliente el mensaje que devuelve Streaming Box
   después de confirmar la nueva fecha.
6. Si el envío de WhatsApp queda incierto y no existe mensaje correlacionado, el
   sistema no cobra de nuevo ni reenvía automáticamente.
7. Repetir una operación ya registrada no vuelve a enviar ni a cobrar.
8. Las operaciones se aíslan por organización y solo están disponibles para
   propietario/administrador con la cuenta de Streaming Box autorizada.
9. Las ventas sin chat siguen mostrando una entrega para copiar, sin crear
   recordatorios ni enviar mensajes.

## Fuera de alcance

- Cambiar precios, reglas de stock, equivalencias o elegibilidad de renovación
  de Streaming Box.
- Renovar suscripciones que no estén asociadas a una venta del cliente en el
  chat actual.
- Reenviar automáticamente un WhatsApp cuyo resultado no se pueda reconciliar.
- Cambiar el comportamiento de códigos, soporte o recordatorios ya enviados.
