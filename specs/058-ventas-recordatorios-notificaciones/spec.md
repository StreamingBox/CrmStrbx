# 058 — Ventas, vencimientos y notificaciones Android

**Carril:** ciclo completo — agrega persistencia de ventas/reminders y dispositivos
push, además de contratos autenticados y un worker en segundo plano.

## Problema

Una venta desde una conversación no cambia el lead a Cliente y el CRM no conserva
la relación entre la suscripción vendida, el chat y su fecha de vencimiento. La
APK actual abre el CRM, pero no recibe avisos cuando llegan mensajes nuevos.

## Comportamiento observable

- Después de que Streaming Box confirma una venta desde un chat, el lead de ese
  contacto pasa inmediatamente a la etapa ganada **Cliente**, aunque falle el
  envío posterior del mensaje con las credenciales.
- Cada artículo vendido desde un chat queda relacionado con su conversación,
  línea de WhatsApp que recibió el chat, pedido, suscripción externa, plataforma
  y fecha de vencimiento. No se copian credenciales de Streaming Box ni mensajes
  históricos. Si esa línea se desconecta o cambia, el recordatorio pasa a
  revisión y no se manda desde otra línea.
- El CRM envía por WhatsApp, desde la misma conversación y línea vinculada, un
  recordatorio entre las 10:00 a. m. y 6:00 p. m. (Bogotá), tres días antes del
  vencimiento. Para planes de tres días o menos, avisa el día del vencimiento.
  Se envía una sola vez; ventas anteriores al despliegue no se reconstruyen ni
  generan avisos.
- Justo antes de enviar, valida en la API administrativa de Streaming Box que
  coincidan el pedido y la suscripción, y que el pedido siga `active`. Si la API
  confirma que falta o está vencido, cancelado o pendiente, el recordatorio se
  omite sin avisar al cliente. Si la API no responde o no se puede verificar la
  identidad/estado, tampoco se envía y queda en revisión.
- No se programan ni envían recordatorios para ChatGPT Cuenta Personal sin
  garantía, YouTube Music ni YouTube Premium; tampoco para Paramount ni las
  suscripciones excluidas por ID. Si alguno ya estaba pendiente o en revisión,
  el worker lo marca omitido antes de enviar.
- Resultados muestra cuántos recordatorios se omitieron por pedido no disponible,
  usando la fecha programada dentro del rango elegido. Las consultas inciertas no
  se mezclan con las omisiones confirmadas.
- Una venta repetida no crea otro recordatorio. Si una notificación no pudo
  confirmarse tras iniciar un envío, queda para revisión y no se reenvía sola.
- La app Android recibe notificaciones genéricas de nuevos mensajes entrantes
  y de recordatorios enviados; no muestra texto del cliente ni credenciales en
  la pantalla bloqueada. Al tocar el aviso abre la Bandeja.
- Android solicita el permiso del sistema para mostrar notificaciones cuando
  corresponde. Sin configuración Firebase, la app y el CRM siguen funcionando,
  pero el push queda desactivado y su estado se identifica como pendiente de
  configuración.
- La descarga de la app mantiene `co.strbx.crm`, su certificado de firma actual
  y un `versionCode` mayor para permitir actualizar la APK previamente publicada
  con esa misma llave.

## Seguridad y límites

- Las ventas, recordatorios y tokens quedan acotados a `organization_id`.
- Los tokens FCM se cifran con la llave de cifrado del CRM y se buscan mediante
  un hash; nunca aparecen en respuestas, mensajes ni logs.
- La integración FCM es opcional, apagada por defecto y solo usa credenciales
  inyectadas por el operador. No guarda mensajes de chat para crear recordatorios.
- El envío usa el transporte WhatsApp ya configurado y conserva sus límites.
  Los fallos ambiguos no se repiten para evitar mensajes duplicados.
- La verificación externa es de solo lectura y reutiliza la credencial
  administrativa cifrada en el CRM. El interruptor de automatización de códigos
  controla las solicitudes de códigos, no esta comprobación de pedidos.
- La APK se compila, su certificado se compara con el archivo publicado y su
  `versionCode` aumenta. La instalación en un emulador o teléfono queda
  pendiente: este equipo no tiene aceleración Android ni dispositivo conectado.
- La entrega push real queda pendiente hasta disponer de configuración de la app
  Firebase y credenciales de envío del proyecto.
