# Plan — 095 Idempotencia de ventas y renovaciones

## Repositorios

- `crm-sales-chat-fix`, rama `codex/sales-idempotency`, basada en CRM
  `v1.10.148`.
- `pagv3strbx`, rama `codex/sales-idempotency-api`, basada en `origin/main`.
- Desplegar primero la API administrativa compatible; después CRM. CRM falla
  cerrado si el endpoint de capacidades no confirma la versión idempotente.

## Diseño

1. En Streaming Box, añadir idempotencia para venta administrativa y
   renovación: clave estable, huella SHA-256 del método/recurso/body, reserva y
   resultado seguro dentro de la transacción que modifica inventario y saldo.
   Repeticiones devuelven el mismo pedido; conflictos de huella devuelven 409.
2. La API cifra la respuesta completa con AES-256-GCM en la misma transacción
   que el débito y conserva una lápida de la clave cuando vence la respuesta.
   Una repetición dentro de 30 días reproduce la respuesta original; vencida,
   responde 410 y nunca crea otro cobro.
3. Añadir un endpoint administrativo de capacidades para que el CRM compruebe
   soporte de idempotencia antes de llamar a una escritura.
4. En CRM, introducir `streaming_box_sales_operation` con clave y huella únicas
   por organización, actor/chat, estado, resumen no secreto, credenciales de
   entrega cifradas y fechas de expiración. La máquina de estados separa
   `requested`, `external_charged`, `sending`, `delivery_unknown`,
   `message_sent`, `recorded`, `needs_review` y `failed`.
5. Reutilizar el login administrativo ya cifrado en Ajustes → Códigos mediante
   un servicio servidor-a-servidor. Agregar rutas CRM autenticadas para
   catálogo, usuarios, inventario y operaciones; no enviar cookies al cliente.
6. Correlacionar el mensaje de entrega con la intención en `message`. El envío
   consulta primero esa correlación; si existe, no vuelve a llamar a WhatsApp.
7. Para venta desde chat, guardar recordatorios, venta, estado de la intención y
   purga del ciphertext en una transacción. Para renovaciones, actualizar la
   fila de recordatorio existente y registrar el pedido nuevo en la misma
   transacción. Para Ventas sin chat, registrar el importe en la misma
   transacción y devolver una sola vez la entrega a la pantalla.
8. Reemplazar las llamadas de escritura del navegador en
   `conversation-sale-dialog.tsx` y `streaming-box-sales-client.tsx` por el
   BFF; conservar la intención durante reintentos y mostrar `needs_review` /
   `delivery_unknown` con una acción explícita de revisión.

## Compatibilidad y recuperación

- Las rutas existentes de Streaming Box sin `Idempotency-Key` mantienen su
  contrato para consumidores previos; el CRM nuevo siempre exige capacidades y
  envía clave en las escrituras.
- La nueva tabla de API es aditiva. La tabla CRM y la correlación en `message`
  son migraciones aditivas.
- Antes de una llamada mutante, se verifica que Streaming Box anuncie
  `inventorySale` y `renewal` idempotentes. Si no, no se cobra.
- Respuestas 4xx explícitas del proveedor se guardan como `failed` sin reintento
  de venta. Timeout/5xx repite solo con la misma clave externa.
- Un envío ambiguo de WhatsApp nunca se reenvía automáticamente; la correlación
  CRM es la primera comprobación. Si falta, la operación queda en revisión.
- No se ejecuta ninguna venta ni renovación real durante desarrollo o
  verificación.

## Verificación

- API: claves repetidas, claves concurrentes, huella distinta, rollback de
  venta/renovación y reconstrucción segura de la entrega desde pedido
  confirmado.
- CRM: cifrado/purga, transiciones, reanudación por etapa, aislamiento por
  organización, correlación de mensajes, una sola llamada a WhatsApp y venta/
  recordatorio atómicos. Añadir una prueba de ciclo de vida con transporte
  simulado antes del release.
- Ejecutar los gates definidos en las guías de ambos repositorios y revisar el
  build de ambos proyectos. No usar credenciales, cuentas ni ventas reales.
- Preflight de producción: respaldo recuperable en Drive, estado del checkout,
  confirmación de las dos ramas y despliegue API antes de CRM.
