# Saludo inicial de Marketplace

## Problema

La regla del perfil no se ejecutaba: la instancia no tiene cerebro conectado,
el agente está apagado y el piloto de IA solo permite un teléfono. El operador
solicitó saludar las primeras consultas de disponibilidad de Marketplace y ya
tiene la respuesta rápida `/saludo` configurada.

## Comportamiento

- Con `MARKETPLACE_GREETING=on`, una primera entrada de texto con enlace válido
  `facebook.com/marketplace/item/<id>` y consulta genérica recibe el saludo
  configurado del perfil o, si está vacío, la respuesta rápida `/saludo`.
- Es una automatización de texto guardado, independiente del agente de IA y de
  su piloto. No llama a modelos ni genera respuestas de producto, precio o pago.
- No saluda cuando el texto ya especifica otro producto, hay mensajes anteriores,
  existe cualquier respuesta saliente, es grupo/Laboratorio, hay handoff o pausa,
  falta la línea original o la entrada tiene más de quince minutos.
- La ingesta histórica no encola saludos. Activarlo no barre conversaciones viejas.
- Si el historial guardó primero una entrada reciente y después llega su evento
  vivo, este puede registrar la intención, conservando los mismos filtros y dedup.
- Una intención única por conversación sobrevive a duplicados y reinicios.
- Antes de enviar se releen el contexto, la pausa, la intervención humana, el
  texto guardado y la línea de origen. Un cambio de línea requiere revisión.
- Solo se reintenta una desconexión conocida previa al envío. Un envío incierto
  o un reinicio durante la entrega queda para revisión, sin repetición automática.
- El saludo queda en el chat como plantilla y se informa su configuración en Agente.
- El servidor reanuda al arrancar las sesiones QR con conexión automática habilitada;
  la recepción y el saludo no esperan a que el operador abra una pantalla.

## Criterios

Reconocer «Hola. ¿Sigue estando disponible?» y el enlace del caso comunicado.
Entregar una sola vez con duplicados, dos workers y reinicios. Respetar organización,
línea, pausas, respuestas manuales, fechas y cambios de plantilla. Mantener el
despacho externo para mensajes que no correspondan a este saludo.
