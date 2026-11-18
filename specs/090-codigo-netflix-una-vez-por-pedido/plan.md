# Plan — código Netflix una vez por pedido

## Alcance

- Añadir un bloqueo atómico por organización y pedido que dure 30 días.
- Obtener el `orderId` de la suscripción Netflix vigente ya vinculada al chat.
- Impedir llamadas repetidas al proveedor y envíos duplicados desde el agente.
- Conservar los bloqueos recientes existentes al migrar desde el candado por
  suscripción.
- Registrar la regla en el árbol de decisiones y en las notas de versión.

## Modelo de datos y compatibilidad

- Crear una tabla aditiva de bloqueos por pedido, sin vínculo a la conversación
  para que borrar un chat no quite la protección del pedido.
- Crear índice único por `organization_id, order_id` para resolver carreras
  entre conversaciones.
- Poblar la tabla nueva desde bloqueos de suscripción cuya fecha más reciente
  todavía esté dentro de 30 días. Mantener intactos los intentos históricos.
- Dejar la tabla anterior en el esquema para no interrumpir una reversión de
  aplicación.

## Implementación

1. Crear esta especificación, el plan, el modelo de datos y las tareas antes del
   código, según el Principio VI.
2. Añadir la migración MariaDB y el esquema Drizzle.
3. Cambiar la reserva atómica del endpoint del agente a la clave del pedido y
   actualizar el mensaje interno de bloqueo.
4. Actualizar el árbol canónico, la guía de despliegue y el changelog.

## Reversión

La migración solo crea y llena una tabla nueva. Una versión anterior ignora esa
tabla y conserva su tabla de bloqueo por suscripción. No se borran pedidos,
suscripciones ni registros de solicitudes.
