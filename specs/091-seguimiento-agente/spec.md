# Códigos, motivos y renovaciones en el CRM

**Carril:** completo por la ampliación compatible de `/api/bot/decision`. Se reutilizan los registros de ventas y eventos.

- Al enviar desde el CRM los pasos completos de Netflix que usa el negocio, se autoriza un intento automático cuando el cliente responde **CÓDIGO** en los siguientes 30 minutos. No se envía una guía simplificada adicional. La consulta usa la acción Netflix **Temporal**, una suscripción vigente y una sola solicitud por pedido cada 30 días. La autorización queda vinculada al chat, mensaje, pedido, suscripción, línea y versión de control.
- Pendientes distingue soporte, renovación, falta de stock confirmada por el agente y pausa. Los motivos internos no se envían al cliente.
- Una renovación explícita aparece bajo **Renovaciones**. Cuando el historial del chat identifica un pedido anterior sin ambigüedad, se muestran plataforma, vencimiento y orden. Una renovación queda a cargo del equipo.

**Criterios:** solo la guía completa que envía el operador desde el CRM autoriza la consulta; mensajes históricos, guías simplificadas y otras plataformas no. Las respuestas distintas de la palabra exacta y la sincronización histórica no consultan códigos. Las guías vencidas, reemplazadas o usadas no autorizan otro envío. El agente sigue respetando ausencia, línea, exclusiones y cambios de control. Una compra nueva con fecha o duración no se clasifica como renovación por ese único dato.
