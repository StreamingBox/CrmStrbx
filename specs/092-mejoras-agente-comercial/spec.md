# Mejoras del agente comercial

**Estado:** implementado; se está verificando el release correctivo 1.10.134.
**Carril:** ligero; sin cambios de base de datos. El evento SSE se amplía de forma aditiva.

## Problema

El agente derivaba preguntas informativas y expresiones naturales al dueño aunque
la guía aprobada pudiera responderlas. Los motivos del traspaso eran genéricos y
el operador podía no enterarse si no tenía abierto el aviso amarillo del chat.

## Comportamiento

- Los precios, stock, modalidades, respuestas de oferta, pagos, renovaciones,
  soporte de cuentas, entrega y comprobantes conservan sus reglas deterministas.
- El modelo puede contestar preguntas informativas solo con hechos explícitos de
  la guía o conocimiento aprobado. No usa conocimiento general para completar
  datos comerciales.
- Se interpreta el contexto de toda la ráfaga y se toleran sinónimos y errores de
  escritura. Si la persona menciona alternativas incompatibles, el agente hace
  una pregunta breve y neutral antes de cotizar.
- Después de una oferta, expresiones claras como «¿me la activas?» avanzan al
  proceso de compra autorizado.
- Las negaciones de pago y las preguntas ambiguas sobre un número o una cuenta
  se dejan en silencio para atención humana. Las consultas personales sobre la
  cuenta no se confunden con preguntas generales de producto.
- El modelo puede leer imágenes para consultas no sensibles. No transcribe
  claves, OTP, códigos, correos privados ni datos bancarios; no valida pagos ni
  entregas por una imagen. Los comprobantes, credenciales y problemas de una
  cuenta existente se dejan en silencio para atención humana.
- Cuando el CRM crea un handoff automático o de soporte/renovación, publica por
  SSE una causa interna de catálogo cerrado. La Bandeja muestra un aviso con el
  contacto, la causa y un botón para abrir el chat. El sonido es distinto al de
  un mensaje y respeta el control de sonido existente.
- El detalle del escalado guarda solo una clave categórica; no almacena el
  contenido del mensaje, la imagen ni datos personales. Los handoffs manuales no
  generan una segunda alerta.

## Criterios de aceptación

1. Una pregunta informativa cubierta explícitamente por la guía puede recibir
   respuesta del modelo sin enviarle precios o stock no confirmados.
2. Una alternativa ambigua provoca una sola pregunta neutral; no cotiza ningún
   producto hasta que la persona elija.
3. Soporte de cuenta, solicitud de renovación, pago, comprobante, credenciales,
   falta de stock y plan no ofrecido siguen en silencio y atención humana.
4. La Bandeja abierta muestra y reproduce el aviso al crearse el handoff; al
   abrirlo se selecciona el chat correcto. Silenciar notificaciones detiene el
   audio, pero conserva el aviso visual.
5. Motivos inválidos del cerebro nunca bloquean el handoff ni se guardan como
   texto libre; se normalizan a una causa segura.
