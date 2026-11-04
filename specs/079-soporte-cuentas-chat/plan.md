# Plan

1. Usar POST /support/tickets multipart y GET de seguimiento existentes; el código
   desplegado de esa API coincide con la fuente inspeccionada.
2. Adaptador frontend dedicado, conserva cookies y no reintenta mutaciones.
3. Tabla de asociación ticket/chat y estado de entrega, índice único org/ticket.
   Claim atómico antes de sendText; fallo ambiguo bloquea reenvío. Autorización y
   consulta scoped en toda entrada interna. Sin almacenar el mensaje en el registro.
4. Formulario reutilizable en /support y modal del chat. Cambiar el botón actual
   a Códigos; agregar Soporte después de Venta. Seguir usando el handoff al abrir.
5. Pruebas de contrato, idempotencia y UI con API/WhatsApp simulados; tipos, lint,
   build, migración, Git y despliegue app con health verificado.

Constitution Check: integración opt-in existente, sin secretos nuevos, separación
de adaptadores, tenant obligatorio, idempotencia durable y pruebas sin envíos reales.
