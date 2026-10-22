# 039 — Varias sesiones de WhatsApp Web

Carril: ciclo completo (toca el modelo de datos y el enrutamiento interno de mensajes).

## Problema

El transporte QR conserva hoy un único cliente global. Un negocio que vincula
otra línea reemplazaría o chocaría con la sesión anterior, y el CRM no sabe por
cuál número entró cada conversación.

## Resultado

- Se pueden vincular varias cuentas WhatsApp Web a la misma organización. Cada
  cuenta tiene su QR, estado, número, sesión persistente y acción independiente
  para reconectar o desvincular.
- Una conversación entrante queda asociada a la cuenta que recibió el mensaje.
  Todos los mensajes que se envíen desde esa conversación —texto, multimedia,
  contacto o ubicación— salen por esa misma cuenta, no por una sesión global.
- El mismo contacto puede tener un hilo distinto por cada línea del negocio;
  sigue siendo un solo contacto del CRM.
- Las conversaciones creadas antes de esta función conservan la sesión QR
  existente mediante una migración compatible con `LocalAuth`.
- Las sesiones marcadas para reconexión automática se reanudan por separado al
  abrir el CRM. Desvincular una cuenta no desconecta ni elimina las otras.
- La línea de negocio asociada se muestra en el encabezado del hilo para que el
  operador pueda confirmar desde cuál número responde.

## Reglas

1. El ID persistente de cuenta identifica una carpeta `LocalAuth` distinta.
2. La organización se comprueba al listar, iniciar y desconectar una sesión.
3. Los mensajes manuales enviados desde el teléfono también se guardan en el
   hilo correspondiente a esa cuenta.
4. La multimedia pendiente conserva tanto el ID del mensaje como el ID de la
   cuenta que lo recibió, y se descarga desde ese cliente.
5. Desvincular cierra solo el navegador elegido y conserva su fila y los hilos
   históricos; el operador puede volver a conectarla más tarde.
6. No se añaden grupos: la bandeja sigue siendo para conversaciones 1:1.

## Criterios de aceptación

- Dos o más sesiones pueden estar en estado `ready` a la vez sin compartir
  carpeta de autenticación ni `Client` de `whatsapp-web.js`.
- Si el cliente escribe al número A y luego al B, ve dos hilos bajo el mismo
  contacto, cada uno con el número de negocio correcto.
- Una respuesta y cada tipo de adjunto soportado se envían usando la sesión del
  hilo seleccionado.
- Reiniciar la aplicación recupera todas las cuentas con reconexión automática
  activada, sin pedir de nuevo el QR cuando la sesión siga válida.
- Al desconectar A, B sigue conectado y sus conversaciones continúan
  respondiendo.

## Fuera de alcance

La Cloud API, el envío de campañas, los grupos de WhatsApp y la selección de
línea para iniciar conversaciones nuevas desde cero. WhatsApp Web sigue siendo
un conector no oficial y de riesgo, adecuado solo para las pruebas que solicitó
el negocio.
