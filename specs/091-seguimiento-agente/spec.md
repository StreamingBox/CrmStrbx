# Códigos, motivos y renovaciones en el CRM

**Carril:** completo por la ampliación compatible de `/api/bot/decision`. Se reutilizan los registros de ventas y eventos.

- En **Códigos → Netflix**, administración puede enviar una guía que autoriza un único intento automático al recibir **CÓDIGO** en ese chat, durante 30 minutos, por una única suscripción Netflix vigente verificada. La intervención posterior o cambiar la línea invalida la guía. Se aplica el límite automático de 30 días por pedido. El control humano y los códigos manuales conservan su comportamiento.
- Pendientes distingue soporte, renovación, falta de stock confirmada por el agente y pausa. Los motivos internos no se envían al cliente.
- Una renovación explícita aparece bajo **Renovaciones**. Cuando el historial del chat identifica un pedido anterior sin ambigüedad, se muestran plataforma, vencimiento y orden. Una renovación queda a cargo del equipo.

**Criterios:** las respuestas distintas de la palabra exacta y la sincronización histórica no consultan códigos. Las guías vencidas, rechazadas, reemplazadas o usadas no autorizan un envío. El agente sigue respetando ausencia, línea, exclusiones y cambios de control. Una compra nueva con fecha o duración no se clasifica como renovación por ese único dato.
