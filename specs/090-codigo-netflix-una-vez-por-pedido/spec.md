# 090 — Código temporal de Netflix una vez por pedido

## Problema

La automatización actual limita solicitudes repetidas por suscripción durante
cinco minutos. El mismo pedido puede tener varias suscripciones o recibir la
palabra **CÓDIGO** desde más de una conversación; ese bloqueo corto permite
solicitar otro código dentro del mismo período de 30 días.

## Comportamiento

- La automatización solicita como máximo un código temporal por pedido de
  Streaming Box durante 30 días desde el primer intento.
- El límite se comparte entre suscripciones, conversaciones y líneas de
  WhatsApp vinculadas al mismo pedido dentro de la organización.
- La primera solicitud reserva el pedido antes de consultar Streaming Box. Una
  solicitud repetida durante los 30 días no llama al proveedor ni envía otro
  mensaje; el chat queda para atención humana sin aviso al cliente.
- Un fallo o resultado incierto conserva el bloqueo para evitar generar otro
  código. La persona revisa el caso.
- Al terminar los 30 días puede intentarse una nueva solicitud solo si la
  suscripción Netflix sigue vigente y se cumplen las demás reglas actuales.
- El bloqueo continúa vigente aunque se elimine la conversación asociada.

## Criterios de aceptación

- Dos intentos simultáneos para suscripciones distintas del mismo pedido
  permiten como máximo una consulta al proveedor.
- Un pedido distinto no queda bloqueado por la solicitud de otro pedido.
- Los bloqueos recientes existentes se migran por pedido usando la solicitud
  más reciente; el historial de intentos no se elimina.
- El código temporal nunca se guarda en la tabla de bloqueos ni se devuelve al
  agente.
- Una repetición no envía mensajes ni explica al cliente por qué se escaló.

## Alcance

La regla rige la entrega automática de códigos Netflix iniciada por el agente
del CRM. Las consultas manuales desde **Códigos** siguen bajo decisión del
operador.
