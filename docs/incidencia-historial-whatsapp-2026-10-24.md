# Historial anterior que no llega a la sesión vinculada — 24/10/2026

## Diagnóstico real

La sesión QR que recibe el chat reportado era la correcta. La primera lectura
del CRM y de la colección de WhatsApp Web coincidía: cinco registros, tres de
texto y dos `notification_template`. Estos últimos se habían importado como
texto vacío. No era un problema de la página de 80 mensajes del navegador.

En esa sesión, `endOfHistoryTransfer` era `false` y el tipo de transferencia
estaba ausente. La sincronización inicial de WhatsApp constaba como terminada.
El cargador nativo de mensajes anteriores no entregó más contenido y la búsqueda
de la dirección telefónica alternativa no devolvió otro historial. No se
imprimieron cuerpos, teléfonos ni llaves de sesión en el diagnóstico.

El operador confirmó que faltaban mensajes anteriores y que su teléfono no
mostraba una opción para autorizar todo el historial del dispositivo vinculado.

## Corrección 1.10.1

- Se conserva una primera muestra de mensajes locales antes de pedir más.
- Se solicitan hasta 500 mensajes del chat, con plazo de lectura de 12 segundos;
  el refresco global y la página inicial conservan sus límites anteriores.
- Una petición de historial aceptada se observa y relee durante hasta 20 segundos
  más el coste de una lectura en vuelo. Se combinan IDs y se conserva lo que ya
  llegó aunque una lectura posterior falle. La UI mantiene el trabajo en curso.
- Se distingue historial completo, parcial, pendiente, limitado y desconocido.
  Terminar el trabajo de revisión no demuestra que llegó todo lo del teléfono.
- Los avisos de protocolo/cifrado no se importan como mensajes; las burbujas de
  texto vacío heredadas se ocultan conservando filas y referencias existentes.

La biblioteca fija el envío de la solicitud a un estado concreto. El CRM conserva
esa condición; no fuerza enums, fronteras de sincronización ni permisos privados
de WhatsApp para eludir la restricción. El informe del proveedor sobre
[transferencias incompletas](https://github.com/wwebjs/whatsapp-web.js/issues/201890)
y el de
[solicitudes aceptadas antes de materializar el historial](https://github.com/wwebjs/whatsapp-web.js/issues/201964)
documentan los dos casos. La clasificación es conservadora ante un estado no
reconocido y no interpreta un bloque terminado como archivo íntegro del teléfono.

## Límite que sigue dependiendo del teléfono

Esta corrección no recupera contenido que WhatsApp no haya enviado a su sesión
vinculada. WhatsApp confirma que no todo el historial se copia a Web y que el
archivo completo puede seguir disponible únicamente en el dispositivo principal:
[ayuda oficial](https://faq.whatsapp.com/653480766448040/).

Si la sesión sigue sin recibirlo, la alternativa es obtener una exportación del
chat desde el teléfono para importarla con fechas y autoría verificadas. Esta
versión no contiene un importador de exportaciones ni desvincula cuentas para
intentar rehacer el emparejamiento. No se declara resuelto el contenido ausente.
