# Plan — 063 Resultados de ventas confirmadas

## Constitution check

- **Aislamiento:** todas las consultas y escrituras del nuevo resumen incluyen
  `organization_id`; las consultas de prospectos excluyen grupos, pruebas,
  contactos personales y laboratorio.
- **Soberanía de datos:** Streaming Box conserva el pedido como fuente de
  verdad. El CRM conserva solo campos financieros de resumen y no replica
  credenciales.
- **Idempotencia:** cada pedido se identifica por organización e ID externo;
  un reintento no duplica la venta y un importe distinto devuelve conflicto.
- **Cohorte:** el número se normaliza quitando `+`, se agrupa por teléfono y se
  usa la fecha del primer mensaje entrante conocido en MariaDB.
- **Complejidad:** tabla aditiva e índice único; el tablero no consulta ni
  descarga historial de pedidos con secretos.

## Diseño

1. Crear `streaming_box_sale` con migración MariaDB aditiva y `recordStreamingBoxSale` idempotente.
2. Registrar la respuesta confirmada del API tanto en ventas directas como en ventas desde chats.
3. Agregar importes, conteos y cubetas por moneda a `SalesBlockDto`.
4. Calcular una cohorte de teléfonos cuyo primer mensaje entrante fue después del corte del 24/10/2026.
5. Mostrar tarjetas y gráfica bajo el `RangePicker` actual; retirar el bloque de higiene.
6. Ocultar y redirigir Pipeline, conservando el cambio de etapa desde la ficha del chat y alternando el panel derecho con un clic.

## Revisión posterior a la implementación

- Las ventas históricas no tienen resumen local; el tablero no usa endpoints que devuelven credenciales para rellenarlas.
- El flujo de venta primero confirma el pedido en Streaming Box y después registra el resumen en CRM; los reintentos locales no vuelven a cobrar.
- Publicación: typecheck, lint, build, configuración Compose, CI del PR y comprobación de `/api/health` tras aplicar migración.
