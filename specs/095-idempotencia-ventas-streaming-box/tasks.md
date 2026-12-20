# Tareas — 095

## Diseño y API Streaming Box

- [x] Documentar el contrato nuevo y el endpoint de capacidades.
- [x] Añadir migración aditiva para idempotencia administrativa.
- [x] Hacer idempotente `POST /admin/inventory/sell` dentro de su transacción.
- [x] Hacer idempotente `POST /admin/orders/:id/renew` dentro de su transacción.
- [x] Cifrar respuestas repetidas y expirar el payload sin habilitar un segundo cobro.
- [x] Cubrir huella distinta, replay cifrado y rollback cuando no se persiste la respuesta.
- [x] Agregar prueba de concurrencia contra MySQL/MariaDB antes del release.

## CRM

- [x] Añadir la intención persistente y la columna de correlación del mensaje.
- [x] Añadir sesión administrativa servidor-a-servidor con la credencial cifrada.
- [x] Añadir BFF de catálogo, usuarios, inventario y operación.
- [x] Reanudar la misma intención sin volver a cobrar y guardar su resultado.
- [x] Enviar el mensaje asociado a la intención una sola vez.
- [x] Registrar venta/recordatorios/estado final en transacción; actualizar
      recordatorio existente para renovaciones.
- [x] Migrar las pantallas de chat y Ventas a las rutas CRM.
- [x] Añadir pruebas de clave estable, capacidades del proveedor, reanudación ambigua y purga al completar.
- [x] Añadir pruebas de ciclo completo, replay y error ambiguo de entrega en CRM.
- [x] Verificar la carrera concurrente de dos solicitudes en una instancia MySQL/MariaDB antes del release.

## Entrega

- [x] Ejecutar typecheck, lint, suites unitarias y builds de ambos proyectos.
- [x] Revisar diffs y migraciones sin hacer ventas reales.
- [ ] Desplegar primero API y comprobar capacidades; luego CRM y verificar salud.
